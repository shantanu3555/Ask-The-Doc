import os
import textract
import pytesseract
from PIL import Image
from docx import Document
from PyPDF2 import PdfReader

from utils.errors import ProcessingError

# Default Windows install path; elsewhere Tesseract is found on PATH
WINDOWS_TESSERACT = r"C:\Program Files\Tesseract-OCR\tesseract.exe"
if os.path.exists(WINDOWS_TESSERACT):
    pytesseract.pytesseract.tesseract_cmd = WINDOWS_TESSERACT

def extract_text_from_pdf(file_path):
    try:
        reader = PdfReader(file_path)
        text = ''
        for page in reader.pages:
            text += page.extract_text() or ''
        return text.strip()
    except Exception as e:
        print(f"[PDF Extraction Error] {e}")
        raise ProcessingError("Error reading PDF file.") from e

def extract_text_from_docx(file_path):
    try:
        doc = Document(file_path)
        return '\n'.join([para.text for para in doc.paragraphs if para.text.strip()])
    except Exception as e:
        print(f"[DOCX Extraction Error] {e}")
        raise ProcessingError("Error reading DOCX file.") from e

def extract_text_from_txt(file_path):
    try:
        with open(file_path, 'r', encoding='utf-8') as f:
            return f.read().strip()
    except Exception as e:
        print(f"[TXT Extraction Error] {e}")
        raise ProcessingError("Error reading TXT file.") from e

def extract_text_from_image(file_path):
    try:
        image = Image.open(file_path)
        return pytesseract.image_to_string(image).strip()
    except Exception as e:
        print(f"[Image OCR Error] {e}")
        raise ProcessingError("Error reading image file.") from e

def extract_text_from_file(file_path):
    ext = os.path.splitext(file_path)[1].lower()

    if ext == '.pdf':
        return extract_text_from_pdf(file_path)
    elif ext == '.docx':
        return extract_text_from_docx(file_path)
    elif ext == '.txt':
        return extract_text_from_txt(file_path)
    elif ext in ['.png', '.jpg', '.jpeg']:
        return extract_text_from_image(file_path)
    else:
        try:
            return textract.process(file_path).decode('utf-8').strip()
        except Exception as e:
            print(f"[Fallback Extraction Error] {e}")
            raise ProcessingError("Unsupported file format or unreadable content.") from e
