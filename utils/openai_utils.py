import os
from openai import OpenAI
from dotenv import load_dotenv
import tiktoken  # Required for token counting

from utils.errors import ProcessingError

# Load environment variables
load_dotenv()
api_key = os.getenv("GEMINI_API_KEY")

if not api_key:
    raise RuntimeError("GEMINI_API_KEY is not configured.")

# Gemini is called through its OpenAI-compatible endpoint
GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/"
MODEL = os.getenv("GEMINI_MODEL", "gemini-flash-lite-latest")

client = OpenAI(api_key=api_key, base_url=GEMINI_BASE_URL, timeout=45, max_retries=1)

# Approximate token count for splitting large text (uses an OpenAI tokenizer)
def count_tokens(text, model="gpt-3.5-turbo"):
    enc = tiktoken.encoding_for_model(model)
    return len(enc.encode(text, disallowed_special=()))

# Split input into chunks; large ones keep the number of rate-limited requests low
def split_text_by_tokens(text, max_tokens=30000, model="gpt-3.5-turbo"):
    chunks, current, current_tokens = [], [], 0

    for sentence in text.split('. '):
        tokens = count_tokens(sentence + ". ", model)
        if current and current_tokens + tokens > max_tokens:
            chunks.append('. '.join(current) + '.')
            current, current_tokens = [], 0
        current.append(sentence)
        current_tokens += tokens

    if current:
        chunks.append('. '.join(current))

    return chunks

def is_mostly_devanagari(text):
    letters = [ch for ch in text if ch.isalpha()]
    devanagari = sum('\u0900' <= ch <= '\u097f' for ch in letters)
    return devanagari > 0.8 * len(letters)


def generate_summary(prompt_text, summary_type="brief", summary_length="medium", language="english", summary_format="paragraph"):
    """
    Generate a summary from given text using a Gemini model.

    Parameters:
    - prompt_text (str): The text to summarize.
    - summary_type (str): 'brief', 'detailed', or 'bullet'.
    - summary_length (str): 'short', 'medium', or 'long'.
    - language (str): Output language.
    - summary_format (str): 'paragraph' or 'bullets'.

    Returns:
    - summary (str): AI-generated summary.
    """
    if not prompt_text.strip():
        raise ProcessingError("No content to summarize.")

    # Instruction sets
    length_instruction = {
        "short": "Keep it concise",
        "medium": "Make it clear and balanced",
        "long": "Include comprehensive details"
    }.get(summary_length.lower(), "Make it clear")

    format_instruction = "in bullet points" if "bullet" in (summary_type.lower(), summary_format.lower().rstrip("s")) else "as a paragraph"

    type_instruction = {
        "brief": "Generate a brief summary",
        "detailed": "Generate a detailed explanation",
        "bullet": "Summarize in bullet points"
    }.get(summary_type.lower(), "Summarize the content")

    language_instruction = {
        "english": "in English",
        "hindi": "only in Hindi, written in Devanagari script, with no English version",
        "marathi": "only in Marathi, written in Devanagari script, with no English version"
    }.get(language.lower(), "in English")

    full_instruction = f"{type_instruction}. {length_instruction}, {format_instruction}, and respond {language_instruction}. Use plain text without Markdown."

    chunks = split_text_by_tokens(prompt_text.strip())
    all_summaries = []

    try:
        for chunk in chunks:
            full_prompt = (
                f"{full_instruction}\n\nText:\n{chunk}\n\n"
                f"Now write the summary {language_instruction}. Output only the summary."
            )

            # The model sometimes answers in English instead, so retry once
            for _ in range(2):
                response = client.chat.completions.create(
                    model=MODEL,
                    reasoning_effort="low",
                    messages=[
                        {"role": "system", "content": "You are an intelligent summarization assistant."},
                        {"role": "user", "content": full_prompt}
                    ],
                    temperature=0.5,
                    max_tokens=4096  # includes the model's thinking tokens
                )
                chunk_summary = response.choices[0].message.content.strip()
                if language.lower() not in ("hindi", "marathi") or is_mostly_devanagari(chunk_summary):
                    break

            all_summaries.append(chunk_summary)

        return "\n\n".join(all_summaries)

    except Exception as e:
        print(f"Summary error: {e}")
        raise ProcessingError("The AI service is busy. Please try again in a minute.") from e

# Answering QnA
def answer_question(context, question, history=()):
    """
    Returns (answer, source, followups). source is a passage quoted from the context or None;
    followups are suggested next questions. history holds earlier (question, answer) pairs.
    """
    earlier = "".join(f"Q: {q}\nA: {a}\n" for q, a in history)
    prompt = (
        f"Document:\n{context}\n\n"
        + (f"Conversation so far:\n{earlier}\n" if earlier else "")
        + f"Question:\n{question}\n\n"
        "Answer the question. Then finish with exactly two more lines.\n"
        "SOURCE: one passage of 5 to 30 words copied exactly, character for character, from the "
        "document that best supports your answer, or none if no passage supports it.\n"
        "NEXT: two short follow-up questions the document can answer, in the language of the "
        "question, separated by |"
    )
    response = client.chat.completions.create(
        model=MODEL,
        reasoning_effort="low",
        messages=[
            {"role": "system", "content": "You are a helpful assistant. Answer from the given context in plain text without Markdown."},
            {"role": "user", "content": prompt}
        ],
        temperature=0.5,
        max_tokens=2048  # includes the model's thinking tokens
    )
    text, _, following = response.choices[0].message.content.partition("NEXT:")
    answer, _, source = text.partition("SOURCE:")
    source = source.strip().strip('"“”')
    if source.lower().rstrip(".") in ("", "none"):
        source = None
    followups = [q.strip() for q in following.split("|") if 3 < len(q.strip()) < 140][:2]
    return answer.strip(), source, followups
