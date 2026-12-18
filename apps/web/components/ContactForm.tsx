'use client';
import { useState } from 'react';
import { Icon } from '@/components/Icons';

export default function ContactForm() {
  const [sent, setSent] = useState(false);
  if (sent) {
    return (
      <div className="form-card done">
        <span className="ico"><Icon name="check" size={34} stroke={2} /></span>
        <h3>Thank you</h3>
        <p>We have your message and will reply by email.</p>
      </div>
    );
  }
  return (
    <form className="form-card" onSubmit={(e) => { e.preventDefault(); setSent(true); }}>
      <h3>Send us a message</h3>
      <label className="lbl">Full name<input required placeholder="Your name" /></label>
      <label className="lbl">Email<input required type="email" placeholder="you@example.com" /></label>
      <label className="lbl">Topic
        <select defaultValue="general">
          <option value="general">General question</option>
          <option value="account">My account</option>
          <option value="deposit">Deposits and withdrawals</option>
          <option value="shares">Shareholders waiting list</option>
        </select>
      </label>
      <label className="lbl">Message<textarea required rows={5} placeholder="How can we help?" /></label>
      <button className="btn btn-gold btn-block" type="submit">Send Message</button>
    </form>
  );
}
