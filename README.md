# Ask The Doc

Upload a document, photo or recording, get a summary in English, Hindi or Marathi, then ask questions about it. When an answer comes from a passage in the document, the app shows you where.

**[Open the live app](https://ask-the-doc-pkbs.onrender.com)** (it may take about a minute to wake up on the first visit)

![Ask The Doc home page](docs/home.png)

## Features

- **Reads many file types:** PDF, Word, PowerPoint, Excel, CSV and text files, images (OCR) and audio (speech to text)
- **Summaries your way:** brief or detailed, short to long, as a paragraph or bullet points
- **Listen:** each summary can be played as audio
- **Ask questions:** answers link to the source passage and suggest follow-up questions
- **Mark up documents:** highlight in five colours, or select text to explain or translate it
- **Admin area:** manage users and summaries, and see usage charts
- **Light and dark themes**, a phone layout and reduced-motion support

## Built with

| Part | Technology |
| --- | --- |
| Backend | Python, Flask, SQLite |
| AI | Google Gemini |
| Files | PyPDF2, python-docx, textract, Tesseract OCR |
| Audio | SpeechRecognition, gTTS, ffmpeg |
| Frontend | Jinja templates, plain CSS and JavaScript |

Passwords are stored as salted hashes, forms are protected against CSRF, and uploaded files are deleted once their text has been read. The extracted text is saved with each summary so you can ask about it later.

## Run it locally

You need Python 3.10 and, for reading images, [Tesseract](https://tesseract-ocr.github.io/tessdoc/Installation.html).

```bash
git clone https://github.com/shantanu3555/Ask-The-Doc.git
cd Ask-The-Doc
python -m venv .venv
.venv\Scripts\activate        # Windows
source .venv/bin/activate     # macOS or Linux
pip install -r requirements.txt
```

Copy `.env.example` to `.env` and fill in `GEMINI_API_KEY` and `FLASK_SECRET_KEY`. Then start the app:

```bash
python app.py
```

Open http://127.0.0.1:5000 and create an account. To make that account an admin, run `python make_admin.py you@example.com`.

## Project structure

```
app.py          Routes and access checks
utils/          AI, file reading, audio, accounts and database
templates/      Pages
static/         Styles, scripts and demo audio
Dockerfile      Production image
render.yaml     Render deployment settings
```
