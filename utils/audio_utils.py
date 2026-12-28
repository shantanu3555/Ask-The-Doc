import os
import subprocess
import uuid

import imageio_ffmpeg
import speech_recognition as sr
from gtts import gTTS

from utils.errors import ProcessingError


def text_to_speech(text: str, language='english') -> str:
    """
    Converts text to speech using gTTS and returns relative path to MP3 file.
    Supported languages: english, hindi, marathi
    """
    try:
        if not text or len(text.strip()) < 10:
            print("Text too short or empty for TTS.")
            return None

        # Language mapping for gTTS
        lang_map = {
            'english': 'en',
            'hindi': 'hi',
            'marathi': 'mr'
        }
        lang_code = lang_map.get(language.lower(), 'en')

        tts = gTTS(text=text.strip(), lang=lang_code)
        filename = f"summary_{uuid.uuid4().hex}.mp3"
        audio_dir = os.path.join("static", "audio")
        os.makedirs(audio_dir, exist_ok=True)
        path = os.path.join(audio_dir, filename)
        tts.save(path)
        print(f"Saved audio summary: {path}")
        return f"/static/audio/{filename}"
    except Exception as e:
        print("Text-to-speech error:", e)
        return None


def convert_audio_to_wav(input_path):
    """
    Converts an audio file to 16 kHz mono WAV using the bundled ffmpeg.
    """
    wav_path = os.path.splitext(input_path)[0] + "_converted.wav"
    subprocess.run(
        [imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-i", input_path, "-ac", "1", "-ar", "16000", wav_path],
        check=True, capture_output=True, timeout=120
    )
    return wav_path


def transcribe_audio(file_path):
    """
    Transcribes spoken content from an audio file.
    """
    wav_path = None
    try:
        recognizer = sr.Recognizer()
        if not file_path.endswith('.wav'):
            wav_path = convert_audio_to_wav(file_path)

        with sr.AudioFile(wav_path or file_path) as source:
            audio_data = recognizer.record(source)

        return recognizer.recognize_google(audio_data)

    except sr.UnknownValueError as e:
        raise ProcessingError("No speech could be understood in this audio.") from e
    except sr.RequestError as e:
        raise ProcessingError("Speech recognition is unavailable, or the recording is too long.") from e
    except Exception as e:
        print(f"[Audio Error] {e}")
        raise ProcessingError("Error reading audio file.") from e
    finally:
        if wav_path and os.path.exists(wav_path):
            os.remove(wav_path)
