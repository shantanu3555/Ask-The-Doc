import os
import re
import sqlite3
import uuid
from functools import wraps
from flask import Flask, render_template, request, redirect, url_for, flash, session, jsonify
from flask_wtf.csrf import CSRFProtect, CSRFError
from dotenv import load_dotenv
from werkzeug.middleware.proxy_fix import ProxyFix

from utils.errors import ProcessingError
from utils.file_utils import extract_text_from_file
from utils.openai_utils import generate_summary, answer_question
from utils.audio_utils import text_to_speech, transcribe_audio
from utils.auth_utils import register_user, validate_user, init_db, get_user_id, is_admin, save_summary, ensure_account
from utils.db_utils import (
    get_total_users,
    get_total_admins,
    get_total_summaries,
    get_summary_count_by_date,
    promote_user_to_admin,
    demote_user_from_admin,
    delete_user_by_id,
    get_all_users,
    get_user_registration_trends,
    get_active_user_stats,
    get_format_usage_stats,
    get_top_active_users
)

load_dotenv()

app = Flask(__name__)
app.secret_key = os.getenv("FLASK_SECRET_KEY")

if not app.secret_key:
    raise RuntimeError("FLASK_SECRET_KEY is not configured.")

UPLOAD_FOLDER = 'uploads'
AUDIO_FOLDER = os.path.join('static', 'audio')
app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER
app.config['MAX_CONTENT_LENGTH'] = 16 * 1024 * 1024
app.config['WTF_CSRF_TIME_LIMIT'] = None  # valid for the whole session
app.config['SESSION_COOKIE_SAMESITE'] = 'Lax'

if os.getenv("RENDER"):  # set by Render, which serves the app over HTTPS behind a proxy
    app.config['SESSION_COOKIE_SECURE'] = True
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1)

AUDIO_EXTENSIONS = {'.mp3', '.wav', '.m4a'}
ALLOWED_EXTENSIONS = AUDIO_EXTENSIONS | {
    '.pdf', '.docx', '.txt', '.png', '.jpg', '.jpeg', '.pptx', '.xlsx', '.csv'
}
EMAIL_PATTERN = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+")
MIN_PASSWORD_LENGTH = 8

CSRFProtect(app)

os.makedirs(UPLOAD_FOLDER, exist_ok=True)
os.makedirs(AUDIO_FOLDER, exist_ok=True)

init_db()

# Free hosting wipes the database on restart, so these accounts are recreated
ensure_account(os.getenv("DEMO_EMAIL"), os.getenv("DEMO_PASSWORD"))
ensure_account(os.getenv("ADMIN_EMAIL"), os.getenv("ADMIN_PASSWORD"), admin=True)


def login_required(view):
    """Redirects to the login page unless the session user still exists."""
    @wraps(view)
    def wrapped(*args, **kwargs):
        if get_user_id(session.get('user')) is None:
            flash("Please log in to access this feature.", "error")
            return redirect(url_for('login'))
        return view(*args, **kwargs)
    return wrapped


def admin_required(view):
    """Checks the database, so a demoted or deleted admin loses access at once."""
    @wraps(view)
    def wrapped(*args, **kwargs):
        if not is_admin(session.get('user')):
            flash("Unauthorized access.", "error")
            return redirect(url_for('home'))
        return view(*args, **kwargs)
    return wrapped


def api_admin_required(view):
    """Like admin_required, but answers with JSON for fetch() callers."""
    @wraps(view)
    def wrapped(*args, **kwargs):
        if not is_admin(session.get('user')):
            return jsonify({'error': 'Unauthorized'}), 403
        return view(*args, **kwargs)
    return wrapped


@app.errorhandler(CSRFError)
def handle_csrf_error(error):
    message = "Your session expired. Please refresh the page and try again."
    if request.is_json:
        return jsonify({"answer": message}), 400
    flash(message, "error")
    return redirect(url_for('home'))


@app.errorhandler(413)
def handle_large_upload(error):
    flash("Upload is too large. The limit is 16 MB in total.", "error")
    return redirect(url_for('summarize'))


@app.route('/healthz')
def healthz():
    return "ok"


@app.route('/')
def home():
    return render_template('home.html')


@app.route('/register', methods=['GET', 'POST'])
def register():
    if request.method == 'POST':
        email = request.form.get('email', '').strip()
        password = request.form.get('password', '')
        if not EMAIL_PATTERN.fullmatch(email):
            flash("Please enter a valid email address.", "error")
            return redirect(request.url)
        if len(password) < MIN_PASSWORD_LENGTH:
            flash(f"Password must be at least {MIN_PASSWORD_LENGTH} characters.", "error")
            return redirect(request.url)
        if register_user(email, password):
            flash("Registration successful. Please log in.")
            return redirect(url_for('login'))
        else:
            flash("Email already registered.", "error")
            return redirect(request.url)
    return render_template('register.html')


@app.route('/login', methods=['GET', 'POST'])
def login():
    if request.method == 'POST':
        email = request.form.get('email', '').strip()
        password = request.form.get('password', '')
        if validate_user(email, password):
            session['user'] = email
            session['is_admin'] = is_admin(email)
            flash("Logged in successfully.")
            return redirect(url_for('home'))
        else:
            flash("That email and password don't match. Please try again.", "error")
            return redirect(request.url)
    return render_template('login.html')


@app.route('/logout')
def logout():
    session.clear()
    response = redirect(url_for('home'))
    response.set_cookie('session', '', expires=0)
    flash("You have been logged out.")
    return response


def get_length_label(value):
    return {"1": "Short", "2": "Medium", "3": "Long"}.get(value, "Medium")


def extract_upload(file):
    """Extracts text from an uploaded file, returning (extension, text).

    The upload is stored under a random name and removed once it has been read.
    """
    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise ProcessingError("This file type is not supported.")

    file_path = os.path.join(app.config['UPLOAD_FOLDER'], uuid.uuid4().hex + ext)
    try:
        file.save(file_path)
        if ext in AUDIO_EXTENSIONS:
            text = transcribe_audio(file_path)
        else:
            text = extract_text_from_file(file_path)
    finally:
        if os.path.exists(file_path):
            os.remove(file_path)

    if not text.strip():
        raise ProcessingError("No readable text was found in this file.")
    return ext, text


@app.route('/summarize', methods=['GET', 'POST'])
@login_required
def summarize():
    if request.method == 'POST':
        files = request.files.getlist('files')
        summary_type = request.form.get('summary_type', 'brief')
        # The slider sends 1-3; the prompt and database use short/medium/long
        summary_length = get_length_label(request.form.get('summary_length', '2')).lower()
        summary_language = request.form.get('summary_language', 'english')
        summary_format = request.form.get('summary_format', 'paragraph')

        results = []

        for file in files:
            if not file:
                continue
            try:
                ext, extracted_text = extract_upload(file)
                summary = generate_summary(extracted_text, summary_type, summary_length, summary_language, summary_format)
            except ProcessingError as e:
                results.append({'filename': file.filename, 'error': str(e)})
                continue

            audio_path = text_to_speech(summary, summary_language)

            save_summary(get_user_id(session['user']), extracted_text, summary, ext.lstrip('.'), summary_length)

            results.append({
                'filename': file.filename,
                'summary': summary,
                'audio_path': audio_path,
                'extracted_text': extracted_text
            })

        if not results:
            flash("Please choose at least one file.", "error")
            return redirect(url_for('summarize'))

        return render_template("summarize.html", results=results, summary_length=summary_length)

    return render_template("summarize.html", results=None)




@app.route("/ask_question", methods=["POST"])
def ask_question():
    if get_user_id(session.get('user')) is None:
        return jsonify({"answer": "Please log in to ask questions."}), 401

    data = request.get_json(silent=True) or {}
    question = data.get("question", "")
    context = data.get("context", "")
    # The last few exchanges, so follow-ups like "why?" make sense
    history = [
        (str(turn.get("question", ""))[:1000], str(turn.get("answer", ""))[:2000])
        for turn in (data.get("history") or [])[-4:] if isinstance(turn, dict)
    ]

    if not question or not context:
        return jsonify({"answer": "Please provide a valid question and context."})

    try:
        answer, source, followups = answer_question(context, question, history)
        return jsonify({"answer": answer, "source": source, "followups": followups})
    except Exception as e:
        print(f"QnA error: {e}")
        return jsonify({"answer": "The AI service is busy. Please try again in a minute."})


@app.route('/my_summaries')
def my_summaries():
    user_email = session.get("user")
    if not user_email:
        return redirect(url_for("login"))

    conn = sqlite3.connect("users.db")
    c = conn.cursor()
    c.execute("SELECT id FROM users WHERE email = ?", (user_email,))
    user = c.fetchone()
    if not user:
        conn.close()
        return redirect(url_for("login"))

    user_id = user[0]
    c.execute("SELECT id, summary, format, length, created_at FROM summaries WHERE user_id = ? ORDER BY created_at DESC", (user_id,))
    summaries = c.fetchall()
    conn.close()

    return render_template("my_summaries.html", summaries=summaries)


@app.route('/delete_summary/<int:summary_id>', methods=['POST'])
@login_required
def delete_my_summary(summary_id):
    conn = sqlite3.connect("users.db")
    c = conn.cursor()
    c.execute(
        "DELETE FROM summaries WHERE id = ? AND user_id = ?",
        (summary_id, get_user_id(session['user']))
    )
    deleted = c.rowcount
    conn.commit()
    conn.close()
    flash(*(("Summary deleted.",) if deleted else ("Summary not found.", "error")))
    return redirect(url_for("my_summaries"))


@app.route('/admin')
@admin_required
def admin_dashboard():
    users = get_all_users()
    with sqlite3.connect("users.db") as conn:
        cursor = conn.cursor()
        cursor.execute('''
            SELECT users.email, summaries.summary, summaries.format, summaries.length, summaries.created_at
            FROM summaries
            JOIN users ON summaries.user_id = users.id
            ORDER BY summaries.created_at DESC
        ''')
        summaries = cursor.fetchall()

    return render_template("admin_dashboard.html",
                           users=users,
                           summaries=summaries,
                           total_users=get_total_users(),
                           total_summaries=get_total_summaries(),
                           admin_count=get_total_admins(),
                           user_count=get_total_users() - get_total_admins(),
                           length_distribution=[])


@app.route('/admin/users')
@admin_required
def admin_users():
    users = get_all_users()
    return render_template("admin_users.html", users=users)


@app.route('/admin/summaries')
@admin_required
def admin_summaries():
    with sqlite3.connect("users.db") as conn:
        cursor = conn.cursor()
        cursor.execute('''
            SELECT summaries.id, users.email, summaries.summary, summaries.format, summaries.length, summaries.created_at
            FROM summaries
            JOIN users ON summaries.user_id = users.id
            ORDER BY summaries.created_at DESC
        ''')
        summaries = cursor.fetchall()

    return render_template("admin_summaries.html", summaries=summaries)


@app.route('/admin/delete_summary/<int:summary_id>', methods=['POST'])
@admin_required
def delete_summary_admin(summary_id):
    with sqlite3.connect("users.db") as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM summaries WHERE id = ?", (summary_id,))
        conn.commit()

    flash("Summary deleted successfully.")
    return redirect(url_for('admin_summaries'))


@app.route('/promote_user/<int:user_id>', methods=['POST'])
@admin_required
def promote_user(user_id):
    promote_user_to_admin(user_id)
    flash("User promoted to admin.")
    return redirect(url_for('admin_users'))


@app.route('/demote_user/<int:user_id>', methods=['POST'])
@admin_required
def demote_user(user_id):
    demote_user_from_admin(user_id)
    flash("User demoted from admin.")
    return redirect(url_for('admin_users'))


@app.route('/delete_user/<int:user_id>', methods=['POST'])
@admin_required
def delete_user(user_id):
    delete_user_by_id(user_id)
    flash("User and their summaries deleted.")
    return redirect(url_for('admin_users'))


@app.route('/admin/data')
@api_admin_required
def admin_data():
    data = {
        'total_users': get_total_users(),
        'total_admins': get_total_admins(),
        'total_summaries': get_total_summaries(),
        'summary_counts_by_date': get_summary_count_by_date()
    }
    return jsonify(data)


@app.route("/admin/insights")
@admin_required
def admin_insights():
    return render_template("admin_insights.html")


@app.route('/admin/insights/data')
@api_admin_required
def admin_insights_data():
    try:
        registration_trends = [{"date": date, "count": count} for date, count in get_user_registration_trends()]
        active_stats = get_active_user_stats()
        format_usage = [{"format": fmt, "count": count} for fmt, count in get_format_usage_stats()]
        top_users = [{"email": email, "count": count} for email, count in get_top_active_users()]
        return jsonify({
            "registration_trends": registration_trends,
            "active_stats": active_stats,
            "format_usage": format_usage,
            "top_users": top_users
        })
    except Exception as e:
        return jsonify({"error": str(e)})


@app.route('/ask')
@login_required
def ask_page():
    flash("Choose a summary below to ask questions about it.")
    return redirect(url_for('my_summaries'))


@app.route('/ask/<int:summary_id>')
@login_required
def ask_summary(summary_id):
    with sqlite3.connect("users.db") as conn:
        row = conn.execute(
            "SELECT original_text, summary, format, length FROM summaries WHERE id = ? AND user_id = ?",
            (summary_id, get_user_id(session['user']))
        ).fetchone()
    if not row:
        flash("Summary not found.", "error")
        return redirect(url_for('my_summaries'))

    return render_template("qna.html", context=row[0] or row[1], summary=row[1],
                           fmt=row[2], length=row[3])


if __name__ == "__main__":
    app.run(debug=os.getenv("FLASK_DEBUG") == "1")
