"use client";

import { useActionState } from "react";
import { createCustomerAction, type CreateCustomerState } from "@/app/actions/customers";

const initialState: CreateCustomerState = {};

export function CustomerForm() {
  const [state, action, pending] = useActionState(createCustomerAction, initialState);

  return (
    <form action={action} className="customer-form">
      <label className="auth-field">
        Customer or business name
        <input name="name" type="text" minLength={1} maxLength={160} autoComplete="name" required placeholder="Customer name" />
      </label>
      <div className="customer-form-row">
        <label className="auth-field">
          Phone number
          <input name="phone" type="tel" maxLength={40} autoComplete="tel" placeholder="+256…" />
        </label>
        <label className="auth-field">
          Email address
          <input name="email" type="email" maxLength={254} autoComplete="email" placeholder="name@example.com" />
        </label>
      </div>
      <label className="auth-field">
        Notes
        <textarea name="notes" maxLength={2000} rows={3} placeholder="Optional account notes" />
      </label>
      {state.error ? <p className="auth-message" role="alert">{state.error}</p> : null}
      {state.success ? <p className="customer-success" role="status">{state.success}</p> : null}
      <button className="auth-submit" type="submit" disabled={pending}>
        {pending ? "Saving customer…" : "Add customer"}
      </button>
    </form>
  );
}
