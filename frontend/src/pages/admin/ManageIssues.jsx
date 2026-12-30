import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import adminService from "./services/adminService";

const QUOTA = { Student: 6, Faculty: 10 };
const today = () => new Date().toLocaleDateString("en-CA");
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + Number(n || 14)); return d.toLocaleDateString("en-CA"); };
const show = (d) => d ? new Date(d).toLocaleDateString("en-GB") : "-";

export default function ManageIssues() {
    const navigate = useNavigate();
    const [memberId, setMemberId] = useState("");
    const [member, setMember] = useState(null);
    const [issues, setIssues] = useState([]);
    const [selected, setSelected] = useState(null);
    const [accession, setAccession] = useState("");
    const [tab, setTab] = useState("Books");
    const [dueOnly, setDueOnly] = useState(false);
    const [popup, setPopup] = useState(false);
    const [book, setBook] = useState({ accession: "", card: "1", immediate: true });
    const [opt, setOpt] = useState({ issue: 14, renew: 14, useDue: false, due: "", fix: false, skip: false, from: "", to: "", noFine: false });
    const [total, setTotal] = useState(0);
    const [msg, setMsg] = useState("");
    const [busy, setBusy] = useState(false);
    const [bookDetails, setBookDetails] = useState(null);
    const memberRef = useRef(null);
    const set = (k, v) => setOpt(p => ({ ...p, [k]: v }));

    const loadTotal = () => adminService.getIssues({ status: "Issued" }).then(r => r.success && setTotal(r.data.length)).catch(() => {});
    useEffect(() => { loadTotal(); }, []);

    const loadIssues = async (id) => {
        const r = await adminService.getIssues({ search: id, status: "All" });
        setIssues((r.data || []).filter(i => ["Issued", "Overdue"].includes(i.status) && i.rollNo?.toLowerCase() === id.toLowerCase()));
        setSelected(null);
    };

    const openMember = async (overrideId) => {
        const id = String(overrideId || memberId).trim();
        if (!id) return memberRef.current?.focus();
        setMember(null); setIssues([]); setMsg(""); setPopup(false); setDueOnly(false);
        if (!opt.fix) setOpt(p => ({ ...p, issue: 14, renew: 14, useDue: false, due: "", skip: false, noFine: false }));
        try {
            const same = (v) => v?.toLowerCase() === id.toLowerCase();
            let found = (await adminService.getStudents({ search: id })).data?.find(s => same(s.rollNo));
            let type = "Student";
            if (!found) { found = (await adminService.getFaculties({ search: id })).data?.find(f => same(f.employeeId)); type = "Faculty"; }
            if (!found) return setMsg("No member found with that ID.");
            if (found.isLocked && !window.confirm("This student is locked. Continue?")) return;
            setMember({ ...found, type, id2: id });
            await loadIssues(id);
        } catch (e) { setMsg(e.message || "Could not load the member."); }
    };

    const loadBookDetails = async (value) => {
        const code = String(value || "").trim();
        if (!code) { setBookDetails(null); return; }
        try {
            const result = await adminService.getBookByAccession(code);
            if (result.success && result.data) {
                setBookDetails(result.data);
                setMsg(`Book found: ${result.data.title || result.data.book || code}`);
            } else {
                setBookDetails(null);
                setMsg("No book found for this accession number.");
            }
        } catch (error) {
            setBookDetails(null);
            setMsg(error.message || "Unable to find this book.");
        }
    };



    const waive = opt.noFine || (opt.skip && (!opt.from || today() >= opt.from) && (!opt.to || today() <= opt.to));
    const quota = member ? QUOTA[member.type] : 0;
    const available = Math.max(quota - issues.length, 0);

    const run = async (call, done) => {
        setBusy(true);
        try {
            const r = await call();
            if (!r.success) throw new Error(r.message);
            setMsg(done);
            await loadIssues(member.id2);
            loadTotal();
            return true;
        } catch (e) { setMsg(e.message || "The action failed."); return false; }
        finally { setBusy(false); }
    };

    const issueBook = async () => {
        const acc = book.accession.trim();
        if (!member || !acc || busy) return;
        if (!available) return setMsg("Quota is full. Return a book first.");
        const ok = await run(() => adminService.issueBook({ student: member.id2, book: acc, returnDate: opt.useDue && opt.due ? opt.due : addDays(opt.issue) }), `Issued ${acc}.`);
        if (ok) setBook(b => ({ ...b, accession: "" }));
    };

    const act = (kind) => {
        const code = accession.trim().toLowerCase();
        const item = code ? issues.find(i => i.accessionNo?.toLowerCase() === code) : issues.find(i => i.id === selected);
        if (!item) return setMsg("Select a book in the list or enter its accession number.");
        if (!window.confirm(`${kind === "renew" ? "Renew" : kind === "lost" ? "Mark as lost" : "Return"} "${item.book}"?`)) return;
        const data = { waiveFine: waive, ...(kind === "renew" && { days: Number(opt.renew), dueDate: opt.useDue ? opt.due : undefined }) };
        const fn = { renew: adminService.renewBook, return: adminService.returnBook, lost: adminService.markBookLost }[kind];
        run(() => fn(item.id, data), "Done.").then(ok => ok && setAccession(""));
    };

    const rows = dueOnly ? issues.filter(i => i.status === "Overdue" || i.dueDate?.slice(0, 10) <= today()) : issues;

    const printReceipt = () => {
        if (!member) return setMsg("Open a member first.");
        const w = window.open("", "_blank", "width=600,height=600");
        if (!w) return setMsg("Allow pop-ups to print receipts.");
        const d = w.document;
        const add = (tag, t) => { const el = d.createElement(tag); el.textContent = t; d.body.appendChild(el); };
        add("h3", "Library Receipt");
        add("p", `${member.name} (${member.id2}) - ${show(new Date())}`);
        issues.forEach(i => add("p", `${i.accessionNo} | ${i.book} | issued ${show(i.issueDate)} | due ${show(i.dueDate)}`));
        w.print();
    };

    const info = (label, value) => <div className="lw-row"><span>{label}</span><output>{value || ""}</output></div>;
    const photo = member?.photo && (/^(http|data)/.test(member.photo) ? member.photo : `${(import.meta.env.VITE_API_URL || "").replace(/\/api.*$/, "")}${member.photo}`);

    return (
        <div className="lw">
            <div className="lw-title font-heading">Circulation Control</div>
            <div className="lw-bar">
                <button onClick={() => { setMember(null); setIssues([]); setMemberId(""); setMsg(""); memberRef.current?.focus(); }}>Options: Clear</button>
                <button className="lw-danger" disabled={!selected} onClick={() => { setAccession(""); act("lost"); }}>Transactions: Mark Lost</button>
                <span role="status">{msg}</span>
            </div>

            <div className="lw-circ">
                <div>
                    <label className="lw-stack"><span className="lw-blue">Member ID</span><div className="lw-pair"><input ref={memberRef} autoFocus value={memberId} onChange={e => setMemberId(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); openMember(); e.currentTarget.select(); } }} placeholder="Click here and scan student QR code" /></div></label>
                    <div className="lw-btns"><button className="lw-primary" onClick={openMember}>Open</button></div>
                    <label className="lw-stack"><span className="lw-blue">Accession No.</span><div className="lw-pair"><input value={accession} onChange={e => setAccession(e.target.value.toUpperCase())} onBlur={e => e.target.value.trim() && loadBookDetails(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); loadBookDetails(e.currentTarget.value); } }} placeholder="Click here and scan book barcode" /></div></label>
                    <div className="lw-btns"><button className="lw-blue-btn" disabled={busy || !member} onClick={() => act("return")}>Return</button><button className="lw-green" disabled={busy || !member} onClick={() => act("renew")}>Renew</button></div>
                    {bookDetails && <div className="lw-book-preview"> <strong>{bookDetails.title || bookDetails.book}</strong><div>Accession No: {bookDetails.accessionNo || accession}</div><div>Author: {bookDetails.author || "-"}</div><div>Status: {bookDetails.copyStatus || bookDetails.status || "-"}</div></div>}
                </div>
                <div>
                    {info("Counter Connected", window.location.hostname)}
                    <label className="lw-row"><span className="lw-red">Material Library</span><select><option>MAIN LIBRARY</option></select></label>
                    {info("Name", member?.name)}
                    <div className="lw-pair">{info("Year", member?.year)}{info("Department", member?.departmentFull || member?.department)}</div>
                    <div className="lw-pair">{info("Type", member?.type)}{info("Category", member && (member.designation || (member.type === "Student" ? "STUDENTS" : "FACULTY")))}</div>
                    {info("Class", member?.department)}
                </div>
                <div className="lw-photo">{photo ? <img src={photo} alt={member.name} /> : <span>No photo</span>}</div>
            </div>

            <div className="lw-cols">
                <fieldset>
                    <div className="lw-pair">{info("Maximum Alloted Quota", quota)}{info("Available", member ? available : "")}</div>
                    <label className="lw-check"><input type="checkbox" checked={opt.skip} onChange={e => set("skip", e.target.checked)} />Do not Calculate Fine</label>
                    <div className="lw-pair">
                        <label className="lw-row"><span>From</span><input type="date" value={opt.from} onChange={e => set("from", e.target.value)} /></label>
                        <label className="lw-row"><span>To</span><input type="date" value={opt.to} onChange={e => set("to", e.target.value)} /></label>
                    </div>
                    <label className="lw-check"><input type="checkbox" checked={opt.noFine} onChange={e => set("noFine", e.target.checked)} />No Fine</label>
                </fieldset>
                <fieldset><legend>Increment Days</legend>
                    <div className="lw-pair"><label className="lw-row"><span>Issue</span><input type="number" min="1" value={opt.issue} onChange={e => set("issue", e.target.value)} /></label>
                        <label className="lw-check"><input type="checkbox" checked={opt.useDue} onChange={e => set("useDue", e.target.checked)} />Due date</label></div>
                    <div className="lw-pair"><label className="lw-row"><span>Renew</span><input type="number" min="1" value={opt.renew} onChange={e => set("renew", e.target.value)} /></label>
                        <input type="date" aria-label="Due date" min={today()} disabled={!opt.useDue} value={opt.due} onChange={e => set("due", e.target.value)} /></div>
                    <div className="lw-pair"><label className="lw-check"><input type="checkbox" checked={opt.fix} onChange={e => set("fix", e.target.checked)} />Fix</label>
                        <button onClick={printReceipt}>🖨 Print Receipts</button></div>
                </fieldset>
            </div>

            <div className="lw-tabs">{["Books", "Serials", "Non-Books", "Back Volumes"].map(t => <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t}</button>)}</div>
            <div className="lw-panel">
                <div className="lw-grid lw-fill">
                    <table><thead><tr><th>Accession No</th><th>Title</th><th>Author</th><th>Card No</th><th>Issue Date</th><th>Due date</th></tr></thead>
                        <tbody>{tab === "Books" ? rows.map((i, n) => <tr key={i.id} className={selected === i.id ? "sel" : ""} onClick={() => { setSelected(i.id); setAccession(""); }}>
                            <td>{i.accessionNo}</td><td>{i.book}</td><td>{i.author}</td><td>{n + 1}</td><td>{show(i.issueDate)}</td><td className={i.status === "Overdue" ? "lw-red" : ""}>{show(i.dueDate)}</td></tr>)
                            : <tr><td colSpan={6}>No {tab} are issued to this member.</td></tr>}</tbody></table>
                </div>
                {popup && <fieldset className="lw-popup"><legend>Book Issue</legend>
                    <label className="lw-row"><span>Accession No</span><input autoFocus value={book.accession} onChange={e => setBook({ ...book, accession: e.target.value.toUpperCase() })} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); if (book.immediate) issueBook(); } }} placeholder="Scan book barcode here" /><button type="button" disabled={busy} onClick={issueBook}>Ok</button></label>
                    <label className="lw-row"><span>Card No</span><select value={book.card} onChange={e => setBook({ ...book, card: e.target.value })}>{Array.from({ length: quota }, (_, i) => <option key={i}>{i + 1}</option>)}</select><button type="button" onClick={() => setPopup(false)}>Cancel</button></label>
                    <label className="lw-check"><input type="checkbox" checked={book.immediate} onChange={e => setBook({ ...book, immediate: e.target.checked })} />Issue Material immediately After Scanning</label>
                </fieldset>}
                <div className="lw-split">
                    <div className="lw-btns"><button onClick={() => setDueOnly(v => !v)}>{dueOnly ? "All Books" : "Books Due"}</button><button onClick={() => navigate("/admin/fines")}>Overdue - Paid / Unpaid Details</button></div>
                    <div className="lw-btns"><button className="lw-primary" disabled={!member} onClick={() => { setTab("Books"); setPopup(true); }}>Issue</button><button className="lw-green" disabled={busy || !member} onClick={() => act("renew")}>Renew</button><button className="lw-blue-btn" disabled={busy || !member} onClick={() => act("return")}>Return</button></div>
                </div>
            </div>

            <div className="lw-status">
                <span className="lw-red">Fine Calculation Mode : {waive ? "OFF" : "ON"}</span>
                <span className="lw-blue">Total Number of Books in Issue in MAIN LIBRARY : {total}</span>
                <span>Current Date : {new Date().toLocaleDateString("en-GB")} {new Date().toLocaleDateString("en-GB", { weekday: "long" })}</span>
                <button onClick={() => navigate("/admin/dashboard")}>Exit</button>
            </div>
        </div>
    );
}
