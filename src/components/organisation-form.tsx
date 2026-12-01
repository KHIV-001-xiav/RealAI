"use client";

import { useActionState } from "react";
import { createOrganisationAction, type CreateOrganisationState } from "@/app/actions/organisation";

const initialState: CreateOrganisationState = {};

export function OrganisationForm() {
  const [state, action, pending] = useActionState(createOrganisationAction, initialState);

  return (
    <form action={action} className="auth-form">
      <label className="auth-field">
        Business or organisation name
        <input name="name" type="text" minLength={2} maxLength={120} autoComplete="organization" placeholder="e.g. Kampala Grain Traders" required />
      </label>
      <div className="onboarding-fields">
        <label className="auth-field">
          Country
          <select name="country" defaultValue="UG" required>
            <option value="UG">Uganda</option>
            <option value="KE">Kenya</option>
            <option value="TZ">Tanzania</option>
            <option value="RW">Rwanda</option>
            <option value="NG">Nigeria</option>
            <option value="GH">Ghana</option>
          </select>
        </label>
        <label className="auth-field">
          Base currency
          <select name="currency" defaultValue="UGX" required>
            <option value="UGX">UGX — Ugandan shilling</option>
            <option value="KES">KES — Kenyan shilling</option>
            <option value="TZS">TZS — Tanzanian shilling</option>
            <option value="RWF">RWF — Rwandan franc</option>
            <option value="NGN">NGN — Nigerian naira</option>
            <option value="GHS">GHS — Ghanaian cedi</option>
            <option value="USD">USD — US dollar</option>
          </select>
        </label>
      </div>
      {state.error ? <p className="auth-message" role="alert">{state.error}</p> : null}
      <button className="auth-submit" type="submit" disabled={pending}>
        {pending ? "Creating workspace…" : "Create my workspace"}
      </button>
    </form>
  );
}
