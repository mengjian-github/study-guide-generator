"use client";

import { useState } from "react";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";

export default function ContactForm({ t }: { t: UiStrings }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [note, setNote] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setStatus("error");
      setNote(t.contactNeedEmailValid);
      return;
    }
    if (!message.trim()) {
      setStatus("error");
      setNote(t.contactNeedMessage);
      return;
    }
    setStatus("sending");
    setNote(t.contactSending);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: name.trim(), email: email.trim(), message: message.trim() }),
      });
      let body: { ok?: boolean; stored?: boolean; error?: string } | null = null;
      try { body = await res.json(); } catch { body = null; }
      if (!res.ok || !body || body.ok !== true || body.stored !== true) {
        throw new Error(body && typeof body.error === "string" ? body.error : "contact_not_stored");
      }
      setStatus("sent");
      setNote(t.contactSent);
      setMessage("");
    } catch {
      setStatus("error");
      setNote(t.contactFailed);
    }
  }

  return (
    <form className="sg-contact-form" data-shipsite-contact onSubmit={submit} noValidate>
      <label className="sg-field">
        <span>{t.contactName}</span>
        <input
          type="text"
          name="name"
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label className="sg-field">
        <span>{t.contactEmail}</span>
        <input
          type="email"
          name="email"
          autoComplete="email"
          placeholder={t.contactEmailPlaceholder}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </label>
      <label className="sg-field">
        <span>{t.contactMessage}</span>
        <textarea
          name="message"
          rows={6}
          placeholder={t.contactMessagePlaceholder}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          required
        />
      </label>
      <button
        type="submit"
        className="sg-btn sg-btn-primary"
        aria-busy={status === "sending" ? "true" : undefined}
        disabled={status === "sending"}
      >
        {status === "sending" ? t.contactSending : t.contactSend}
      </button>
      <p
        className={`sg-contact-status${status === "error" ? " is-error" : ""}`}
        data-shipsite-status
        role="status"
        aria-live="polite"
      >
        {note ? formatMessage(note, {}) : ""}
      </p>
    </form>
  );
}
