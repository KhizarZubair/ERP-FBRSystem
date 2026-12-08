import { useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { Button, Card, FormActions, Input, Notice, Select, Textarea, Badge } from "../../components/ui";
import { provinces } from "../../data/demo";
import { api, ApiError } from "../../lib/api";
import type { FieldErrors } from "../../lib/api";
import { navigate } from "../../lib/navigation";
import { customerApi, customerDraft } from "./customerApi";
import type { CustomerDraft, CustomerRecord } from "./customerApi";

type BuyerVerification = { data: { active: boolean; status: string; registration_type: string; source: string; is_offline?: boolean; message?: string } };

export function CustomerForm({ companyId, customer }: { companyId: number; customer?: CustomerRecord }) {
    const [draft, setDraft] = useState(() => customerDraft(customer));
    const [busy, setBusy] = useState(false);
    const [verifying, setVerifying] = useState(false);
    const [message, setMessage] = useState("");
    const [errors, setErrors] = useState<FieldErrors>({});
    const [verifiedNumber, setVerifiedNumber] = useState("");
    const [verification, setVerification] = useState<BuyerVerification["data"]>();
    const lock = useRef(false);

    function change(key: keyof CustomerDraft, value: string | boolean) {
        setDraft(current => ({ ...current, [key]: value }));
        setErrors(current => ({ ...current, [key]: [] }));
        if (key === "ntn" && value !== verifiedNumber) {
            setVerifiedNumber("");
            setVerification(undefined);
            setMessage("");
        }
    }

    const field = (key: Exclude<keyof CustomerDraft, "is_active">) => ({
        name: key, value: draft[key] || "", error: errors[key]?.[0],
        onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => change(key, event.target.value),
    });

    const isRegistered = draft.registration_type === "Registered";
    const ntnValue = String(draft.ntn || "").trim();
    const cnicValue = String(draft.cnic || "").trim();
    const validNtn = /^[0-9]{7,8}$/.test(ntnValue);

    const isVerified = Boolean(ntnValue && verifiedNumber === ntnValue && verification && !verification.is_offline && verification.source === "fbr");
    const verifiedRegistrationType = verification && ["registered", "unregistered"].includes(verification.registration_type.toLowerCase())
        ? verification.registration_type.toLowerCase() === "registered" ? "Registered" : "Unregistered"
        : undefined;

    const canSave = !busy;

    async function verifyBuyer() {
        if (!validNtn || verifying) return;
        setVerifying(true); setMessage(""); setVerification(undefined);
        try {
            const response = await api<BuyerVerification>(
                `/api/v1/companies/${companyId}/fbr/buyer-verification?registration_number=${encodeURIComponent(ntnValue)}&date=${new Date().toISOString().slice(0, 10)}`
            );
            const result = response.data;
            setVerification(result);
            setVerifiedNumber(ntnValue);
            if (result.is_offline) {
                setMessage("FBR verification is currently unavailable. You may save the customer record and verify it before submitting an invoice to FBR.");
            } else if (["registered", "unregistered"].includes(result.registration_type?.toLowerCase())) {
                setMessage(`Live FBR result: ${result.registration_type} · ${result.status}. Review the result before applying it.`);
            } else {
                setMessage("FBR did not confirm this NTN as an active registered taxpayer.");
            }
        } catch (error) {
            setVerifiedNumber("");
            setVerification(undefined);
            setMessage("FBR verification is currently unavailable. You may save the customer record and verify it later.");
        } finally { setVerifying(false); }
    }

    return <Card title={customer ? "Edit Customer" : "Create Customer"}><form onSubmit={async event => {
        event.preventDefault();
        if (lock.current || !canSave) return;

        // Custom validation check
        const newErrors: FieldErrors = {};
        if (isRegistered) {
            if (!ntnValue) {
                newErrors.ntn = ["Buyer NTN is required for registered customers."];
            } else if (!/^[0-9]{7,8}$/.test(ntnValue)) {
                newErrors.ntn = ["Buyer NTN must be 7 or 8 digits."];
            }
            if (cnicValue && !/^[0-9]{13}$/.test(cnicValue)) {
                newErrors.cnic = ["CNIC must be 13 digits without dashes."];
            }
        } else {
            if (ntnValue && !/^[0-9]{7,8}$/.test(ntnValue)) {
                newErrors.ntn = ["Buyer NTN must be 7 or 8 digits if provided."];
            }
            if (cnicValue && !/^[0-9]{13}$/.test(cnicValue)) {
                newErrors.cnic = ["Buyer CNIC must be 13 digits without dashes if provided."];
            }
        }

        if (Object.keys(newErrors).length > 0) {
            setErrors(newErrors);
            return;
        }

        lock.current = true; setBusy(true); setMessage(""); setErrors({});
        try {
            const payload: CustomerDraft = {
                ...draft,
                registration_type: draft.registration_type,
                ntn: ntnValue,
                cnic: cnicValue,
                ntn_cnic: isRegistered ? ntnValue : (cnicValue || ntnValue),
            };
            await customerApi.save(companyId, payload, customer?.id);
            navigate("/customers");
        } catch (error) {
            setMessage(error instanceof Error ? error.message : "Could not save customer.");
            if (error instanceof ApiError) setErrors(error.errors);
        } finally { lock.current = false; setBusy(false); }
    }}>
        {message && <Notice tone="warning">{message}</Notice>}
        <fieldset className="form-fields" disabled={busy}>
            <div className="form-grid">
                {/* Registration Type Selection (Check / Toggle) */}
                <div className="field" style={{ gridColumn: "1 / -1" }}>
                    <label style={{ fontWeight: 600, marginBottom: "0.5rem", display: "block" }}>
                        Registration Type (FBR Tax Status) *
                    </label>
                    <div style={{ display: "flex", gap: "2rem", alignItems: "center", padding: "0.5rem 0" }}>
                        <label style={{ display: "inline-flex", alignItems: "center", gap: "0.5rem", cursor: "pointer", fontWeight: 500 }}>
                            <input
                                type="radio"
                                name="registration_type"
                                value="Registered"
                                checked={isRegistered}
                                onChange={() => {
                                    change("registration_type", "Registered");
                                    setVerification(undefined);
                                    setVerifiedNumber("");
                                }}
                            />
                            <span>Registered Buyer (Active Sales Taxpayer)</span>
                        </label>
                        <label style={{ display: "inline-flex", alignItems: "center", gap: "0.5rem", cursor: "pointer", fontWeight: 500 }}>
                            <input
                                type="radio"
                                name="registration_type"
                                value="Unregistered"
                                checked={!isRegistered}
                                onChange={() => {
                                    change("registration_type", "Unregistered");
                                    setVerification(undefined);
                                    setVerifiedNumber("");
                                }}
                            />
                            <span>Unregistered Buyer (Consumer / Walk-in)</span>
                        </label>
                    </div>
                    <small className="field-hint">
                        {isRegistered
                            ? "Registered buyers require a valid 7 or 8-digit NTN (Used for Scenario SN001)."
                            : "Unregistered buyers do not require NTN or CNIC (13-digit CNIC optional; used for Scenario SN002)."}
                    </small>
                </div>

                <Input label="Business / customer name" required maxLength={255} {...field("name")} />
                <Input label="Customer code" required={!!customer} maxLength={50} pattern={"[A-Za-z0-9_\\-]+"} placeholder="Generated automatically if left blank" {...field("code")} />

                <div className="field">
                        <label htmlFor="customer-ntn">Buyer NTN{isRegistered ? " *" : " (Optional)"}</label>
                        <input
                            id="customer-ntn"
                            name="ntn"
                            value={draft.ntn || ""}
                            inputMode="numeric"
                            pattern="[0-9]{7,8}"
                            maxLength={8}
                            required={isRegistered}
                            placeholder="7 or 8-digit NTN (e.g. 0711153)"
                            aria-invalid={!!errors.ntn || !!errors.ntn_cnic}
                            onChange={event => change("ntn", event.target.value)}
                        />
                        <small className={errors.ntn || errors.ntn_cnic ? "field-error" : "field-hint"}>
                            {errors.ntn?.[0] || errors.ntn_cnic?.[0] || (isRegistered ? "7 or 8 digits without dashes. Required for registered-buyer invoices." : "Optional 7 or 8-digit NTN without dashes.")}
                        </small>
                        {verification && verifiedNumber === ntnValue && (
                            <div className="customer-verification-status">
                                <Badge tone={verification.active ? "success" : "warning"}>
                                    {verification.is_offline ? "Verification unavailable" : "Live FBR result"}
                                </Badge>
                                <span>{verification.registration_type} · {verification.status}</span>
                            </div>
                        )}
                        {isVerified && verifiedRegistrationType && verifiedRegistrationType !== draft.registration_type && (
                            <Button type="button" variant="secondary" onClick={() => change("registration_type", verifiedRegistrationType)}>
                                Confirm and apply: {verifiedRegistrationType}
                            </Button>
                        )}
                </div>

                {/* CNIC Field: If Registered, optional. If Unregistered, required and NTN is hidden! */}
                <div className="field">
                    <label htmlFor="customer-cnic">Buyer CNIC (Optional)</label>
                    <input
                        id="customer-cnic"
                        name="cnic"
                        value={draft.cnic || ""}
                        inputMode="numeric"
                        pattern="[0-9]{13}"
                        maxLength={13}
                        required={false}
                        placeholder="13-digit CNIC without dashes (e.g. 4210112345671)"
                        aria-invalid={!!errors.cnic}
                        onChange={event => change("cnic", event.target.value)}
                    />
                    <small className={errors.cnic ? "field-error" : "field-hint"}>
                        {errors.cnic?.[0] || "Optional 13-digit CNIC without dashes."}
                    </small>
                </div>

                <Select label="Province" required options={[{ value: "", label: "Select province" }, ...provinces]} {...field("province")} />
                <Select label="Status" options={["Active", "Inactive"]} value={draft.is_active ? "Active" : "Inactive"} onChange={event => change("is_active", event.target.value === "Active")} error={errors.is_active?.[0]} />
                <Input label="City (optional)" maxLength={100} {...field("city")} />
                <Textarea label="Billing / business address" required maxLength={2000} {...field("address")} />
                <Input label="Email" type="email" maxLength={255} {...field("email")} />
                <Input label="Phone" type="tel" maxLength={30} {...field("phone")} />
            </div>
            <FormActions>
                <Button variant="secondary" onClick={() => navigate("/customers")}>Cancel</Button>
                <Button type="button" variant="secondary" disabled={!validNtn || verifying || busy} onClick={verifyBuyer}>
                    {verifying ? "Checking FBR…" : "Verify NTN with FBR"}
                </Button>
                <Button type="submit" disabled={!canSave}>{busy ? "Saving…" : customer ? "Update Customer" : "Save Customer"}</Button>
            </FormActions>
        </fieldset>
    </form></Card>;
}
