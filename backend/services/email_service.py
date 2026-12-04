"""Real SMTP Email Delivery Service for AutoEval.

Supports Contact Us notifications and secure Evaluation Result sharing invitations.
Reads configuration strictly from environment variables (backend/.env) and never
hardcodes or logs secrets/passwords/tokens.
"""

from datetime import datetime, timezone
import html
import os
import smtplib
import socket
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.utils import formatdate, make_msgid
from typing import Optional, Tuple

from dotenv import load_dotenv

_ENV_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".env"))
_LAST_ENV_MTIME: Optional[float] = os.path.getmtime(_ENV_PATH) if os.path.isfile(_ENV_PATH) else None


def _reload_env_if_modified() -> None:
    """Reload backend/.env automatically if edited on disk (prevents stale cached env vars)."""
    global _LAST_ENV_MTIME
    if not os.path.isfile(_ENV_PATH):
        return
    try:
        cur_mtime = os.path.getmtime(_ENV_PATH)
    except OSError:
        return
    if _LAST_ENV_MTIME is None or cur_mtime != _LAST_ENV_MTIME:
        load_dotenv(_ENV_PATH, override=True)
        _LAST_ENV_MTIME = cur_mtime


def _normalize_smtp_password(raw_pw: Optional[str]) -> str:
    """Strip surrounding quotes/newlines and normalize 4x4 spaced Google App Passwords."""
    pw = (raw_pw or "").strip().strip("\"'").strip()
    no_spaces = pw.replace(" ", "")
    if len(no_spaces) == 16 and no_spaces.isalpha():
        return no_spaces
    return pw


class EmailDeliveryError(Exception):
    """Raised when SMTP configuration is incomplete or email provider rejects delivery."""

    def __init__(self, detail: str, status_code: int = 502):
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


def get_smtp_config() -> dict:
    """Read SMTP settings dynamically from environment variables (reloading .env if changed)."""
    _reload_env_if_modified()
    host = (os.getenv("SMTP_HOST") or "smtp.gmail.com").strip().strip("\"'")
    port_raw = (os.getenv("SMTP_PORT") or "587").strip().strip("\"'")
    try:
        port = int(port_raw)
    except ValueError:
        port = 587

    username = (os.getenv("SMTP_USERNAME") or os.getenv("SMTP_USER") or "").strip().strip("\"'")
    password = _normalize_smtp_password(os.getenv("SMTP_PASSWORD"))
    from_email = (os.getenv("SMTP_FROM_EMAIL") or username or "").strip().strip("\"'")
    use_tls_env = os.getenv("SMTP_USE_TLS")
    use_tls = True if use_tls_env is None else use_tls_env.strip().lower() not in ("0", "false", "no")

    return {
        "host": host,
        "port": port,
        "username": username,
        "password": password,
        "from_email": from_email,
        "use_tls": use_tls,
    }


def get_contact_receiver_email() -> str:
    """Return configured recipient address for Contact Us notifications."""
    _reload_env_if_modified()
    return (
        os.getenv("CONTACT_RECEIVER_EMAIL")
        or os.getenv("CONTACT_RECIPIENT_EMAIL")
        or "officialautoeval@gmail.com"
    ).strip().strip("\"'")


def validate_smtp_config(cfg: Optional[dict] = None) -> Tuple[bool, str]:
    """Validate that required SMTP credentials are present."""
    cfg = cfg or get_smtp_config()
    missing = []
    if not cfg["host"]:
        missing.append("SMTP_HOST")
    if not cfg["username"]:
        missing.append("SMTP_USERNAME")
    if not cfg["password"]:
        missing.append("SMTP_PASSWORD")
    if not cfg["from_email"]:
        missing.append("SMTP_FROM_EMAIL")

    if missing:
        return (
            False,
            f"Email delivery is not configured ({', '.join(missing)} missing in backend/.env). "
            "Configure valid SMTP credentials in backend/.env.",
        )
    return True, ""


def _open_authenticated_smtp(cfg: dict):
    """
    Open SMTP connection (with STARTTLS on 587 or SSL on 465) and authenticate separately,
    giving clear distinction between network/TLS connection issues vs credential rejection.
    """
    smtp_host = cfg["host"]
    smtp_port = cfg["port"]
    smtp_user = cfg["username"]
    smtp_password = cfg["password"]
    use_tls = cfg["use_tls"]

    # Step 1: Connect and upgrade TLS
    try:
        if smtp_port == 465 and use_tls:
            server = smtplib.SMTP_SSL(smtp_host, smtp_port, timeout=20)
            server.ehlo()
        else:
            server = smtplib.SMTP(smtp_host, smtp_port, timeout=20)
            server.ehlo()
            if use_tls:
                server.starttls()
                server.ehlo()
    except (smtplib.SMTPConnectError, socket.gaierror, TimeoutError, OSError, smtplib.SMTPException) as conn_err:
        print(f"[Email Service] SMTP connection/TLS step failed for {smtp_host}:{smtp_port}: {type(conn_err).__name__}")
        raise EmailDeliveryError(
            f"Could not connect or establish TLS with SMTP server {smtp_host}:{smtp_port}. "
            "Check SMTP_HOST, SMTP_PORT, and network connectivity.",
            status_code=502,
        )

    # Step 2: Authenticate with configured SMTP provider
    try:
        server.login(smtp_user, smtp_password)
    except (smtplib.SMTPAuthenticationError, smtplib.SMTPServerDisconnected):
        try:
            server.quit()
        except Exception:
            pass
        print(f"[Email Service] SMTP authentication failed (host={smtp_host}, username={smtp_user}).")
        raise EmailDeliveryError(
            f"SMTP authentication failed at {smtp_host}. Verify SMTP_USERNAME and SMTP_PASSWORD in backend/.env.",
            status_code=502,
        )
    except smtplib.SMTPException as auth_err:
        try:
            server.quit()
        except Exception:
            pass
        print(f"[Email Service] SMTP login protocol error: {type(auth_err).__name__}")
        raise EmailDeliveryError(
            f"SMTP login failed ({type(auth_err).__name__}).",
            status_code=502,
        )

    return server


def verify_smtp_connection() -> dict:
    """Test SMTP connection, STARTTLS handshake, and authentication without sending an email."""
    cfg = get_smtp_config()
    is_valid, err_msg = validate_smtp_config(cfg)
    if not is_valid:
        raise EmailDeliveryError(err_msg, status_code=503)

    server = _open_authenticated_smtp(cfg)
    try:
        server.noop()
    finally:
        try:
            server.quit()
        except Exception:
            pass

    return {
        "connected": True,
        "authenticated": True,
        "host": cfg["host"],
        "port": cfg["port"],
        "username": cfg["username"],
        "from_email": cfg["from_email"],
    }


def send_email(
    *,
    to_email: str,
    subject: str,
    plain_text: str,
    html_body: str,
    reply_to: Optional[str] = None,
    purpose: str = "notification",
) -> str:
    """
    Send a real email through the configured SMTP server.
    Sets RFC 5322 Date and Message-ID headers, captures the SMTP provider's DATA
    queue acknowledgement, and raises EmailDeliveryError on any rejection/failure.
    Returns the provider queue acknowledgement string. Never logs passwords or tokens.
    """
    cfg = get_smtp_config()
    is_valid, err_msg = validate_smtp_config(cfg)
    if not is_valid:
        print(f"[Email Service] Delivery blocked ({purpose}): {err_msg}")
        raise EmailDeliveryError(err_msg, status_code=503)

    smtp_host = cfg["host"]
    smtp_port = cfg["port"]
    smtp_from = cfg["from_email"]

    msg_mime = MIMEMultipart("alternative")
    msg_mime["Subject"] = subject
    msg_mime["From"] = f"AutoEval Platform <{smtp_from}>"
    msg_mime["To"] = to_email
    msg_mime["Date"] = formatdate(localtime=True)
    msg_mime["Message-ID"] = make_msgid(domain=smtp_host or "localhost")
    if reply_to:
        msg_mime["Reply-To"] = reply_to

    msg_mime.attach(MIMEText(plain_text, "plain", "utf-8"))
    msg_mime.attach(MIMEText(html_body, "html", "utf-8"))

    print(
        f"[Email Service] Dispatching {purpose} email from='{smtp_from}' to='{to_email}' "
        f"reply_to='{reply_to or '-'}' via {smtp_host}:{smtp_port}..."
    )

    server = _open_authenticated_smtp(cfg)
    try:
        mail_code, mail_resp = server.mail(smtp_from)
        if mail_code >= 400:
            detail = mail_resp.decode("utf-8", errors="replace")
            print(f"[Email Service] MAIL FROM rejected ({mail_code}): {detail}")
            raise EmailDeliveryError(f"SMTP rejected sender address ({mail_code}): {detail}", status_code=502)

        rcpt_code, rcpt_resp = server.rcpt(to_email)
        if rcpt_code >= 400:
            detail = rcpt_resp.decode("utf-8", errors="replace")
            print(f"[Email Service] RCPT TO rejected for '{to_email}' ({rcpt_code}): {detail}")
            raise EmailDeliveryError(f"SMTP rejected recipient '{to_email}' ({rcpt_code}): {detail}", status_code=502)

        data_code, data_resp = server.data(msg_mime.as_bytes())
        data_text = data_resp.decode("utf-8", errors="replace").strip()
        if data_code >= 400:
            print(f"[Email Service] DATA rejected for '{to_email}' ({data_code}): {data_text}")
            raise EmailDeliveryError(f"SMTP rejected message payload ({data_code}): {data_text}", status_code=502)

        print(
            f"[Email Service] Provider accepted {purpose} email for '{to_email}' "
            f"(code={data_code}, reply='{data_text}')."
        )
        return data_text
    except EmailDeliveryError:
        raise
    except smtplib.SMTPException as smtp_err:
        print(f"[Email Service] SMTP protocol error for {purpose}: {type(smtp_err).__name__}")
        raise EmailDeliveryError(
            f"SMTP server failed to accept email ({type(smtp_err).__name__}).",
            status_code=502,
        )
    finally:
        try:
            server.quit()
        except Exception:
            pass


def send_contact_enquiry_email(
    *,
    full_name: str,
    sender_email: str,
    institution_name: str,
    subject: str,
    enquiry_type: str,
    message: str,
    submitted_at: Optional[datetime] = None,
) -> None:
    """Send Contact Us notification email to CONTACT_RECEIVER_EMAIL with Reply-To set to sender."""
    receiver = get_contact_receiver_email()
    dt = submitted_at or datetime.now(timezone.utc)
    timestamp_str = dt.strftime("%d %b %Y, %I:%M:%S %p UTC")

    email_subject = "New Contact Us Enquiry – AutoEval"

    plain_text = (
        "AutoEval – New Contact Us Enquiry\n"
        "========================================\n"
        f"Sender Name:       {full_name}\n"
        f"Sender Email:      {sender_email}\n"
        f"Institution Name:  {institution_name}\n"
        f"Enquiry Type:      {enquiry_type}\n"
        f"Subject:           {subject}\n"
        f"Submitted At:      {timestamp_str}\n\n"
        "Message:\n"
        f"{message}\n"
        "========================================\n"
        "Reply directly to this email to respond to the sender.\n"
        "AutoEval Examination Evaluation Platform\n"
    )

    e_name = html.escape(full_name)
    e_email = html.escape(sender_email)
    e_inst = html.escape(institution_name)
    e_type = html.escape(enquiry_type)
    e_subj = html.escape(subject)
    e_msg = html.escape(message).replace("\n", "<br/>")
    e_time = html.escape(timestamp_str)

    html_body = f"""<!DOCTYPE html>
<html>
  <body style="margin:0; padding:0; background-color:#FAFAFC; font-family:Arial, Helvetica, sans-serif; color:#0B1B45;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px; width:100%; background:#FFFFFF; border:1px solid #F5B8F9; border-radius:16px; overflow:hidden;">
            <tr>
              <td style="background:#FBD4FD; padding:20px 24px; border-bottom:1px solid #F5B8F9;">
                <div style="font-size:12px; font-weight:700; color:#86198F; letter-spacing:0.6px; text-transform:uppercase;">AutoEval Platform</div>
                <h1 style="margin:4px 0 0; font-size:20px; font-weight:800; color:#0B1B45;">New Contact Us Enquiry</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:24px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:14px; border-collapse:collapse;">
                  <tr>
                    <td style="padding:8px 0; border-bottom:1px solid #E2E8F0; font-weight:700; width:155px; color:#475569;">Sender Name</td>
                    <td style="padding:8px 0; border-bottom:1px solid #E2E8F0; color:#0B1B45;">{e_name}</td>
                  </tr>
                  <tr>
                    <td style="padding:8px 0; border-bottom:1px solid #E2E8F0; font-weight:700; color:#475569;">Sender Email</td>
                    <td style="padding:8px 0; border-bottom:1px solid #E2E8F0;"><a href="mailto:{e_email}" style="color:#86198F; font-weight:700; text-decoration:none;">{e_email}</a></td>
                  </tr>
                  <tr>
                    <td style="padding:8px 0; border-bottom:1px solid #E2E8F0; font-weight:700; color:#475569;">Institution</td>
                    <td style="padding:8px 0; border-bottom:1px solid #E2E8F0; color:#0B1B45;">{e_inst}</td>
                  </tr>
                  <tr>
                    <td style="padding:8px 0; border-bottom:1px solid #E2E8F0; font-weight:700; color:#475569;">Enquiry Type</td>
                    <td style="padding:8px 0; border-bottom:1px solid #E2E8F0; color:#0B1B45;">{e_type}</td>
                  </tr>
                  <tr>
                    <td style="padding:8px 0; border-bottom:1px solid #E2E8F0; font-weight:700; color:#475569;">Subject</td>
                    <td style="padding:8px 0; border-bottom:1px solid #E2E8F0; font-weight:700; color:#0B1B45;">{e_subj}</td>
                  </tr>
                  <tr>
                    <td style="padding:8px 0; font-weight:700; color:#475569;">Submitted At</td>
                    <td style="padding:8px 0; color:#475569;">{e_time}</td>
                  </tr>
                </table>

                <div style="margin-top:20px; padding:16px; background:#F8FAFC; border:1px solid #E2E8F0; border-radius:12px;">
                  <div style="font-size:12px; font-weight:700; text-transform:uppercase; color:#475569; margin-bottom:8px;">Message</div>
                  <div style="font-size:14px; line-height:1.6; color:#1E293B;">{e_msg}</div>
                </div>

                <p style="margin:20px 0 0; font-size:12px; color:#64748B;">
                  You can reply directly to this email to contact <strong>{e_name}</strong> ({e_email}).
                </p>
              </td>
            </tr>
            <tr>
              <td style="background:#F8FAFC; padding:14px 24px; border-top:1px solid #E2E8F0; font-size:11px; color:#94A3B8; text-align:center;">
                AutoEval Examination Evaluation Platform
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>"""

    return send_email(
        to_email=receiver,
        subject=email_subject,
        plain_text=plain_text,
        html_body=html_body,
        reply_to=sender_email,
        purpose="contact_enquiry",
    )


def send_shared_evaluation_email(
    *,
    recipient_email: str,
    usn: str,
    subject_name: str,
    semester: Optional[str],
    marks_value: Optional[float],
    max_marks: Optional[float],
    marks_type_label: str,
    view_url: str,
    download_url: Optional[str],
    expires_at: Optional[datetime],
    include_marks: bool = True,
) -> None:
    """Send branded AutoEval email inviting a recipient to view and download a shared evaluated answer sheet."""
    sem_display = semester or "N/A"
    if not include_marks:
        marks_display = "View securely in portal"
        marks_type_label = "Evaluation Result"
    elif marks_value is not None and max_marks:
        pct = round((marks_value / max_marks) * 100.0, 1)
        marks_display = f"{marks_value} / {max_marks} ({pct}%)"
    elif marks_value is not None:
        marks_display = f"{marks_value}"
    else:
        marks_display = "Available in portal"

    expiry_str = expires_at.strftime("%d %b %Y") if expires_at else "30 days"
    email_subject = "An Evaluated Answer Sheet Has Been Shared With You – AutoEval"

    download_plain = (
        f"\nDownload Answer Sheet:\n{download_url}\n" if download_url else ""
    )
    plain_text = (
        "AutoEval – Shared Evaluated Answer Sheet\n"
        "========================================\n\n"
        "An evaluated answer sheet has been shared with you through AutoEval.\n\n"
        "You can view the evaluation marks, question-wise breakdown and feedback, "
        "and download the original answer sheet using the secure link below.\n\n"
        f"Student USN:   {usn}\n"
        f"Subject:       {subject_name}\n"
        f"Semester:      {sem_display}\n"
        f"Marks Type:    {marks_type_label}\n"
        f"Score:         {marks_display}\n"
        f"Link Valid To: {expiry_str}\n\n"
        "View Evaluation:\n"
        f"{view_url}\n"
        f"{download_plain}\n"
        "========================================\n"
        "This link grants secure, read-only access solely to this shared evaluation.\n"
        "AutoEval Examination Evaluation Platform\n"
    )

    e_usn = html.escape(usn)
    e_subject = html.escape(subject_name)
    e_sem = html.escape(sem_display)
    e_marks_type = html.escape(marks_type_label)
    e_marks = html.escape(marks_display)
    e_view_url = html.escape(view_url, quote=True)
    e_expiry = html.escape(expiry_str)

    download_html_btn = ""
    if download_url:
        e_dl_url = html.escape(download_url, quote=True)
        download_html_btn = f"""
                  <a href="{e_dl_url}" style="display:inline-block; margin:8px 6px 0; padding:12px 22px; background:#FFFFFF; color:#0B1B45; border:1px solid #CBD5E1; border-radius:10px; font-size:13px; font-weight:700; text-decoration:none;">
                    Download Answer Sheet
                  </a>"""

    html_body = f"""<!DOCTYPE html>
<html>
  <body style="margin:0; padding:0; background-color:#FAFAFC; font-family:Arial, Helvetica, sans-serif; color:#0B1B45;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px; width:100%; background:#FFFFFF; border:1px solid #F5B8F9; border-radius:16px; overflow:hidden;">
            <tr>
              <td style="background:#FBD4FD; padding:22px 24px; border-bottom:1px solid #F5B8F9;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                  <tr>
                    <td>
                      <span style="display:inline-block; background:#4A0E4E; color:#FFFFFF; font-weight:800; font-size:12px; padding:6px 10px; border-radius:8px; letter-spacing:0.5px;">AE</span>
                      <span style="font-size:18px; font-weight:800; color:#0B1B45; margin-left:8px; vertical-align:middle;">Auto<span style="color:#86198F;">Eval</span></span>
                    </td>
                    <td align="right" style="font-size:11px; font-weight:700; color:#4A0E4E; text-transform:uppercase;">
                      Shared Evaluation
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:26px 24px;">
                <p style="margin:0 0 12px; font-size:15px; line-height:1.6; color:#0B1B45; font-weight:700;">
                  An evaluated answer sheet has been shared with you through AutoEval.
                </p>
                <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#475569;">
                  You can view the evaluation marks, question-wise breakdown and feedback, and download the original answer sheet using the secure link below.
                </p>

                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F8FAFC; border:1px solid #E2E8F0; border-radius:12px; font-size:14px; margin-bottom:22px;">
                  <tr>
                    <td style="padding:10px 16px; border-bottom:1px solid #E2E8F0; font-weight:700; color:#475569; width:165px;">Student USN</td>
                    <td style="padding:10px 16px; border-bottom:1px solid #E2E8F0; font-weight:800; color:#0B1B45; font-family:monospace;">{e_usn}</td>
                  </tr>
                  <tr>
                    <td style="padding:10px 16px; border-bottom:1px solid #E2E8F0; font-weight:700; color:#475569;">Subject</td>
                    <td style="padding:10px 16px; border-bottom:1px solid #E2E8F0; color:#0B1B45; font-weight:700;">{e_subject}</td>
                  </tr>
                  <tr>
                    <td style="padding:10px 16px; border-bottom:1px solid #E2E8F0; font-weight:700; color:#475569;">Semester</td>
                    <td style="padding:10px 16px; border-bottom:1px solid #E2E8F0; color:#0B1B45;">{e_sem}</td>
                  </tr>
                  <tr>
                    <td style="padding:10px 16px; font-weight:700; color:#475569;">{e_marks_type}</td>
                    <td style="padding:10px 16px; font-weight:800; color:#86198F;">{e_marks}</td>
                  </tr>
                </table>

                <div style="text-align:center; padding:8px 0 12px;">
                  <a href="{e_view_url}" style="display:inline-block; margin:8px 6px 0; padding:13px 26px; background:#0B1B45; color:#FFFFFF; border-radius:10px; font-size:14px; font-weight:700; text-decoration:none;">
                    View Evaluation
                  </a>{download_html_btn}
                </div>

                <p style="margin:18px 0 0; font-size:12px; color:#64748B; text-align:center; line-height:1.5;">
                  This private link expires on <strong>{e_expiry}</strong> and grants access only to this evaluation.<br/>
                  If the button does not work, copy this link into your browser:<br/>
                  <a href="{e_view_url}" style="color:#86198F; word-break:break-all;">{e_view_url}</a>
                </p>
              </td>
            </tr>
            <tr>
              <td style="background:#F8FAFC; padding:14px 24px; border-top:1px solid #E2E8F0; font-size:11px; color:#94A3B8; text-align:center;">
                AutoEval Examination Evaluation Platform
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>"""

    send_email(
        to_email=recipient_email,
        subject=email_subject,
        plain_text=plain_text,
        html_body=html_body,
        purpose="shared_evaluation",
    )
