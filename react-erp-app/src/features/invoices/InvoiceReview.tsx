import { Modal } from "../../components/Modal";
import { useRef, useState } from "react";
import { Badge, Button, Card, Notice, PageHeader , RefreshButton } from "../../components/ui";
import { useAuth } from "../auth/AuthContext";
import { navigate } from "../../lib/navigation";
import { failureMessage, useApiQuery } from "../../lib/useApiQuery";
import { invoiceApi, invoiceBase, statusLabel } from "./invoiceApi";
import type { InvoiceRecord } from "./invoiceApi";
import { InvoiceSummary } from "./InvoiceSummary";
import { FbrInvoicePanel } from "./FbrInvoicePanel";
import { FbrInvoicePrint } from "./FbrInvoicePrint";

export function InvoiceReview({ id }: { id: string }) {
    const { activeCompany } = useAuth(); const company = activeCompany!; const owner = company.role === "owner";
    const query = useApiQuery<{ data: InvoiceRecord }>(invoiceBase(company.id) + "/" + id);
    const [confirmDelete, setConfirmDelete] = useState(false); const [busy, setBusy] = useState(false);
    const [error, setError] = useState(""); const lock = useRef(false);
    const [approvalVersion, setApprovalVersion] = useState("");
    const invoice = query.data?.data;
    const approved = invoice?.status === "approved";
    async function approve() {
        if (!invoice || lock.current || approvalVersion !== invoice.version) return;
        lock.current = true; setBusy(true); setError("");
        try {
            await invoiceApi.approve(company.id, invoice.id, invoice.version);
            setApprovalVersion(""); query.reload();
        } catch (failure) { setError(failureMessage(failure)); }
        finally { lock.current = false; setBusy(false); }
    }
    async function remove() {
        if (!invoice || lock.current) return; lock.current = true; setBusy(true); setError("");
        try { await invoiceApi.delete(company.id, invoice.id, invoice.version); navigate("/invoices"); }
        catch (failure) { setError(failureMessage(failure)); } finally { lock.current = false; setBusy(false); }
    }
    async function reopen() {
        if (!invoice || lock.current) return; lock.current = true; setBusy(true); setError("");
        try { await invoiceApi.reopen(company.id, invoice.id, invoice.version); query.reload(); }
        catch (failure) { setError(failureMessage(failure)); } finally { lock.current = false; setBusy(false); }
    }
    if (query.error) return <Notice tone="warning">{query.error} <RefreshButton variant="quiet" onClick={query.reload} label="Try again" /></Notice>;
    if (!invoice) return <p role="status">Loading invoice…</p>;
    return <>
        <PageHeader title={invoice.number} description={invoice.fbr_status === "accepted" ? "Accepted FBR invoice and immutable submission record." : "Review, approve, validate and confirm before FBR submission."}
            actions={<div className="actions">
                <Button variant="secondary" onClick={() => navigate("/invoices")}>Back to invoices</Button>
                {owner && invoice.editable && <Button variant="secondary" disabled={busy} onClick={() => navigate(`/invoices/${invoice.id}/edit`)}>Edit invoice</Button>}
                {owner && invoice.editable && <Button variant="danger" disabled={busy} onClick={() => setConfirmDelete(true)}>Delete invoice</Button>}
            </div>} />
        
        {error && <Notice tone="warning">{error} <RefreshButton variant="quiet" onClick={() => { setApprovalVersion(""); query.reload(); }} label="Reload invoice" /></Notice>}
        <div className="actions section-gap"><Badge>{statusLabel(invoice.status)}</Badge><Badge>{statusLabel(invoice.fbr_status)}</Badge></div>
        {invoice.approved_at && <p className="reference-note">Approved: {new Date(invoice.approved_at).toLocaleString()}</p>}
        {invoice.fbr_invoice_number && <p>FBR reference: {invoice.fbr_invoice_number}</p>}
        <InvoiceSummary invoice={invoice} />
        <FbrInvoicePrint invoice={invoice} />
        {owner && invoice.status === "draft" && <Card title="Review saved invoice">
            <p>Check the saved seller, buyer, items and totals. Approval prepares this invoice for FBR verification.</p>
            <label className="invoice-confirmation"><input type="checkbox" checked={approvalVersion === invoice.version} disabled={busy}
                onChange={event => setApprovalVersion(event.target.checked ? invoice.version : "")} />I confirm the saved invoice is correct and approve it.</label>
            <div className="actions"><Button disabled={busy || approvalVersion !== invoice.version} onClick={() => { void approve(); }}>Approve invoice</Button>
                <Button variant="secondary" disabled={busy} onClick={() => navigate(`/invoices/${invoice.id}/edit`)}>Edit draft</Button>
                <Button variant="danger" disabled={busy} onClick={() => setConfirmDelete(true)}>Delete draft</Button></div>
        </Card>}
        {owner && approved && invoice.fbr_status === "validation_failed" && <Card title="FBR validation rejected">
            <Notice tone="warning">FBR validation rejected this invoice. Reopen it to correct the saved details and approve it again.</Notice>
            <Button variant="secondary" disabled={busy} onClick={() => { void reopen(); }}>Reopen for correction</Button>
        </Card>}
        {confirmDelete && <Modal title="Delete invoice?" busy={busy} onClose={() => setConfirmDelete(false)}>
            <p>Delete {invoice.number}? This permanently removes this unsubmitted invoice.</p>
            <div className="actions">
                <Button variant="secondary" disabled={busy} onClick={() => setConfirmDelete(false)}>Cancel</Button>
                <Button variant="danger" disabled={busy} onClick={() => { void remove(); }}>Confirm delete</Button>
            </div>
        </Modal>}
        {owner && (approved || !invoice.editable) && <FbrInvoicePanel companyId={company.id} invoice={invoice} onUpdated={query.reload} />}
    </>;
}
