import { useState, useEffect, useRef } from "react";
import BulkUploadModal from "./components/BulkUploadModal";
import ExportBooksModal from "./components/ExportBooksModal";
import { XCircle, ScanBarcode } from "lucide-react";
import { useNavigate } from "react-router-dom";
import adminService from "./services/adminService";

// Maps the Advanced / Controls & Links fields from a book record into form state
const advancedFromBook = (b) => ({
    series: b.series || "",
    priceName: b.priceName || "Rupees",
    conversionRate: b.conversionRate || "",
    controlNumber: b.controlNumber || "",
    issn: b.issn || "",
    keyword: b.keyword || "",
    originatedFrom: b.originatedFrom || "",
    bookSize: b.bookSize || "",
    editor: b.editor || "",
    lookUnder: b.lookUnder || "",
    illustration: b.illustration || "",
    isDead: !!b.isDead,
    isDamaged: !!b.isDamaged,
    isLost: !!b.isLost,
    traceOnTransaction: !!b.traceOnTransaction,
    pageVerifyAlert: !!b.pageVerifyAlert,
    searchInKeyword: !!b.searchInKeyword,
    plates: b.plates || "",
    nbMaterialCode: b.nbMaterialCode || "",
    linkedParts: Array.isArray(b.linkedParts) ? b.linkedParts : [],
    bookmarks: Array.isArray(b.bookmarks) ? b.bookmarks : []
});

export default function ManageBooks() {
    const navigate = useNavigate();
    const [showInfo, setShowInfo] = useState(false);
    const [books, setBooks] = useState([]);
    // allBooks holds every book with no active filters — used exclusively
    // to populate the department / subject / language / category / year
    // dropdowns in the Generate Report modal so they always show real values
    // from the database, not just the current page/filter slice.
    const [allBooks, setAllBooks] = useState([]);
    const [activeTab, setActiveTab] = useState("basics");
    const [linkInput, setLinkInput] = useState("");
    const [linkSelected, setLinkSelected] = useState("");
    const [bmAccession, setBmAccession] = useState("");
    const [bmNotes, setBmNotes] = useState("");
    const [showBulkModal, setShowBulkModal] = useState(false);
    const [showExportModal, setShowExportModal] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [selectedBooks, setSelectedBooks] = useState([]);
    const [loading, setLoading] = useState(false);
    const [masterData, setMasterData] = useState({ departments: [], languages: [], subjects: [], publishers: [], vendors: [] });

    // Add copies modal state
    const [showAddCopiesModal, setShowAddCopiesModal] = useState(false);
    const [copiesForm, setCopiesForm] = useState({
        totalCopies: "1",
        startingAccessionNo: "",
        shelfLocation: "",
        issueType: "Issuable",
        purchaseDate: new Date().toISOString().split('T')[0]
    });

    // Search by Accession Number state
    const [searchAccession, setSearchAccession] = useState("");
    const accessionInputRef = useRef(null);

    // Filters state
    const [filters, setFilters] = useState({
        keyword: "",
        field: "", // blank for global search
        department: "",
        subject: "",
        issueType: "",
        availability: ""
    });

    // Form fields state
    const initialFormState = {
        isbn: "",
        title: "",
        subtitle: "",
        author: "",
        publisher: "",
        publicationPlace: "",
        edition: "",
        indianEdition: false,
        year: "",
        price: "",
        departmentId: "",
        languageId: "",
        subjectId: "",
        publisherId: "",
        vendorId: "",
        department: "",
        subject: "",
        language: "",
        category: "",
        bindingType: "",
        callNumber: "",
        contentPages: "",
        textPages: "",
        remarks: "",
        purchaseDate: new Date().toISOString().split('T')[0],
        vendor: "",
        invoiceNumber: "",
        fundSource: "",
        purchaseCost: "",
        giftBook: false,
        giftNote: "",
        totalCopies: "1",
        startingAccessionNo: "",
        accessionNo: "",
        shelfLocation: "",
        issueType: "Issuable",
        status: "Available",
        ...advancedFromBook({})
    };
    const [form, setForm] = useState(initialFormState);
    const [isEditing, setIsEditing] = useState(false);
    const [loadedBookId, setLoadedBookId] = useState(null);

    // Status text below Accession Number Search
    const [searchStatus, setSearchStatus] = useState(null);

    // Success / Error toast notifications
    const [toast, setToast] = useState({ show: false, message: "", type: "success" });

    // Auto-hide toast
    useEffect(() => {
        if (toast.show) {
            const timer = setTimeout(() => {
                setToast(prev => ({ ...prev, show: false }));
            }, 4000);
            return () => clearTimeout(timer);
        }
    }, [toast.show]);

    useEffect(() => {
        const loadMasterData = async () => {
            try {
                const [departments, languages, subjects, publishers, vendors] = await Promise.all([
                    adminService.getSubEntries('departments'), adminService.getSubEntries('languages'),
                    adminService.getSubEntries('subjects'), adminService.getSubEntries('publishers'),
                    adminService.getSubEntries('vendors')
                ]);
                setMasterData({
                    departments: departments.data || [], languages: languages.data || [], subjects: subjects.data || [],
                    publishers: publishers.data || [], vendors: vendors.data || []
                });
            } catch (error) {
                console.error('Unable to load book master data:', error);
                setToast({ show: true, message: 'Unable to load master-data options.', type: 'error' });
            }
        };
        loadMasterData();
    }, []);

    // Fetch the full unfiltered catalog once on mount so the Generate Report
    // filter dropdowns always contain every department / category / year that
    // exists in the database — not just what is visible on the current page.
    const fetchAllBooks = async () => {
        try {
            const res = await adminService.getBooks({ limit: 99999 });
            if (res.success) setAllBooks(res.data);
        } catch (err) {
            console.error("Error fetching full catalog for report filters:", err);
        }
    };

    // Fetch the filtered/paginated display list; also refreshes full-catalog
    // metadata so Generate Report dropdowns stay in sync with any mutations.
    const fetchBooks = async () => {
        try {
            setLoading(true);
            const res = await adminService.getBooks(filters);
            if (res.success) {
                setBooks(res.data.map(b => ({ ...b, _id: b.id })));
                fetchAllBooks(); // keep report filter dropdowns up to date
            }
        } catch (error) {
            console.error("Error fetching books:", error);
        } finally {
            setLoading(false);
        }
    };

    // Refresh display list whenever filters change
    useEffect(() => {
        fetchBooks();
    }, [filters]);

    // Load full catalog once on mount for report dropdown metadata
    useEffect(() => {
        fetchAllBooks();
    }, []);

    // Accession Number Search / Auto-fill logic
    const handleSearchByAccession = async (overrideAccession) => {
        const accessionNo = (typeof overrideAccession === "string" ? overrideAccession : searchAccession).trim();
        if (!accessionNo) {
            setSearchStatus({ type: "error", message: "Please enter an Accession Number to search." });
            return;
        }

        try {
            setLoading(true);
            setSearchStatus(null);
            const res = await adminService.getBookByAccession(accessionNo);
            if (res.success && res.data) {
                const b = res.data;
                setForm({
                    isbn: b.isbn || "",
                    title: b.title || "",
                    subtitle: b.subtitle || "",
                    author: b.author || "",
                    publisher: b.publisher || "",
                    publicationPlace: b.publicationPlace || "",
                    edition: b.edition || "",
                    indianEdition: !!b.indianEdition,
                    year: b.year || "",
                    price: b.price || "",
                    departmentId: b.departmentId || "",
                    languageId: b.languageId || "",
                    subjectId: b.subjectId || "",
                    publisherId: b.publisherId || "",
                    vendorId: b.vendorId || "",
                    department: b.department || "",
                    subject: b.subject || "",
                    language: b.language || "",
                    category: b.category || "",
                    bindingType: b.bindingType || "",
                    callNumber: b.callNumber || "",
                    contentPages: b.contentPages || "",
                    textPages: b.textPages || "",
                    remarks: b.remarks || "",
                    purchaseDate: b.purchaseDate || new Date().toISOString().split('T')[0],
                    vendor: b.vendor || "",
                    invoiceNumber: b.invoiceNumber || "",
                    fundSource: b.fundSource || "",
                    purchaseCost: b.purchaseCost || "",
                    giftBook: !!b.giftBook,
                    giftNote: b.giftNote || "",
                    totalCopies: b.totalCopies || "",
                    startingAccessionNo: "",
                    accessionNo: b.accessionNo || accessionNo,
                    shelfLocation: b.shelfLocation || "",
                    issueType: b.issueType || "Issuable",
                    status: b.copyStatus || b.status || "Available",
                    ...advancedFromBook(b)
                });
                setIsEditing(true);
                setLoadedBookId(b.id);
                setSearchStatus({ type: "success", message: `Book copy found (Status: ${b.copyStatus || 'Active'}). Details auto-filled.` });
                setToast({ show: true, message: "Book details loaded successfully.", type: "success" });
            }
        } catch (error) {
            setSearchStatus({ type: "info", message: "Accession number does not exist. You can create a new book record." });
            setIsEditing(false);
            setLoadedBookId(null);
            setForm(prev => ({
                ...initialFormState,
                startingAccessionNo: accessionNo
            }));
        } finally {
            setLoading(false);
        }
    };

    // Row selection in table loads details
    const handleRowSelect = (bookId) => {
        const book = books.find(b => b._id === bookId || b.id === bookId);
        if (book) {
            setForm({
                isbn: book.isbn || "",
                title: book.title || "",
                subtitle: book.subtitle || "",
                author: book.author || "",
                publisher: book.publisher || "",
                publicationPlace: book.publicationPlace || "",
                edition: book.edition || "",
                indianEdition: !!book.indianEdition,
                year: book.year || "",
                price: book.price || "",
                departmentId: book.departmentId || "",
                languageId: book.languageId || "",
                subjectId: book.subjectId || "",
                publisherId: book.publisherId || "",
                vendorId: book.vendorId || "",
                department: book.department || "",
                subject: book.subject || "",
                language: book.language || "",
                category: book.category || "",
                bindingType: book.bindingType || "",
                callNumber: book.callNumber || "",
                contentPages: book.contentPages || "",
                textPages: book.textPages || "",
                remarks: book.remarks || "",
                purchaseDate: new Date().toISOString().split('T')[0],
                vendor: book.vendor || "",
                invoiceNumber: book.invoiceNumber || "",
                fundSource: book.fundSource || "",
                purchaseCost: book.purchaseCost || "",
                giftBook: !!book.giftBook,
                giftNote: book.giftNote || "",
                totalCopies: book.totalCopies || "",
                startingAccessionNo: "",
                accessionNo: "",
                shelfLocation: "",
                issueType: "Issuable",
                status: "Available",
                ...advancedFromBook(book)
            });
            setIsEditing(true);
            setLoadedBookId(book._id || book.id);
            setSearchStatus({ type: "success", message: "Book details loaded from selection." });
            setToast({ show: true, message: "Book details loaded successfully.", type: "success" });

            // Scroll form into view smoothly
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    };

    // Reset Form
    const handleClearForm = async () => {
        setForm(initialFormState);
        setIsEditing(false);
        setLoadedBookId(null);
        setSearchStatus(null);
        setSearchAccession("");
        try {
            const result = await adminService.getNextAccessionNumber();
            const next = result?.data?.accessionNo;
            if (next !== undefined && next !== null) {
                setForm(prev => ({ ...prev, accessionNo: String(next), startingAccessionNo: String(next) }));
                setSearchAccession(String(next));
                setSearchStatus({ type: "success", message: `Next available accession number: ${next}` });
            }
        } catch (error) {
            setSearchStatus({ type: "error", message: error.message || "Could not load the next accession number." });
        }
    };

    // Validation helper
    const validateForm = () => {
        if (!form.title.trim()) { alert("Book Title is required."); return false; }
        if (!form.author.trim()) { alert("Author is required."); return false; }
        if (!form.departmentId) { alert("Department is required."); return false; }
        if (!form.subjectId) { alert("Subject is required."); return false; }
        if (!form.year) { alert("Year of Publishing is required."); return false; }
        if (!form.price || Number(form.price) < 0) { alert("A valid Book Price is required."); return false; }
        if (!isEditing) {
            if (!form.totalCopies || Number(form.totalCopies) < 1) { alert("Number of Copies must be at least 1."); return false; }
            if (!form.purchaseDate) { alert("Purchase Date is required."); return false; }
        }
        return true;
    };

    // Save Book (New record)
    const handleSaveBook = async () => {
        if (isEditing) {
            alert("You are in edit mode. Click Clear to prepare the form for a new book record.");
            return;
        }
        if (!validateForm()) return;

        try {
            setLoading(true);
            const res = await adminService.addBook(form);
            if (res.success) {
                setToast({ show: true, message: "Book created successfully!", type: "success" });
                handleClearForm();
                fetchBooks();
            }
        } catch (error) {
            alert(error.message || "Error saving book.");
        } finally {
            setLoading(false);
        }
    };

    // Update Book
    const handleUpdateBook = async () => {
        if (!isEditing || !loadedBookId) {
            alert("Please search or select a book record to update.");
            return;
        }
        if (!validateForm()) return;

        try {
            setLoading(true);
            const res = await adminService.editBook(loadedBookId, form);
            if (res.success) {
                setToast({ show: true, message: "Book details updated successfully!", type: "success" });
                fetchBooks();
            }
        } catch (error) {
            alert(error.message || "Error updating book.");
        } finally {
            setLoading(false);
        }
    };

    // Add Copies Submit
    const handleAddCopiesSubmit = async () => {
        if (!loadedBookId) return;
        const copiesVal = parseInt(copiesForm.totalCopies, 10);
        if (isNaN(copiesVal) || copiesVal < 1) {
            alert("Number of copies to add must be at least 1.");
            return;
        }

        try {
            setLoading(true);
            const res = await adminService.addCopies(loadedBookId, copiesForm);
            if (res.success) {
                setToast({ show: true, message: `${copiesVal} copies added successfully!`, type: "success" });
                setShowAddCopiesModal(false);
                setCopiesForm({
                    totalCopies: "1",
                    startingAccessionNo: "",
                    shelfLocation: "",
                    issueType: "Issuable",
                    purchaseDate: new Date().toISOString().split('T')[0]
                });
                fetchBooks();
            }
        } catch (error) {
            alert(error.message || "Error adding copies");
        } finally {
            setLoading(false);
        }
    };

    // Delete Book
    const handleDeleteBook = async () => {
        if (!isEditing || !loadedBookId) {
            alert("Please search or select a book record to delete.");
            return;
        }
        if (!window.confirm("Are you sure you want to delete this book? This will permanently delete all physical copies.")) return;

        try {
            setLoading(true);
            const res = await adminService.deleteBook(loadedBookId);
            if (res.success) {
                setToast({ show: true, message: "Book deleted successfully!", type: "success" });
                handleClearForm();
                fetchBooks();
            }
        } catch (error) {
            alert(error.message || "Error deleting book.");
        } finally {
            setLoading(false);
        }
    };

    const handleExport = async (options) => {
        try {
            setExporting(true);
            const payload = {
                exportType: options.exportType || "all",
                format: options.format || "xlsx",
                department: options.department || "",
                subject: options.subject || "",
                language: options.language || "",
                category: options.category || "",
                author: options.author || "",
                publisher: options.publisher || "",
                issueType: options.issueType || "",
                shelfLocation: options.shelfLocation || "",
                fromDate: options.fromDate || "",
                toDate: options.toDate || "",
                publicationYear: options.publicationYear || "",
                availability: options.availability || ""
            };

            const response = await adminService.exportBooks(payload);
            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(errorText || "Export request failed");
            }

            const contentType = response.headers.get("content-type") || "";
            if (!contentType.includes("spreadsheet") && !contentType.includes("xlsx") && payload.format === "xlsx") {
                throw new Error("The export endpoint did not return a valid Excel workbook.");
            }

            const blob = await response.blob();
            if (!blob.size) {
                throw new Error("The exported workbook is empty.");
            }

            const disposition = response.headers.get("content-disposition") || "";
            const match = disposition.match(/filename="?([^";]+)"?/i);
            const fileName = match?.[1] || `books_export_${new Date().toISOString().slice(0, 10)}.${payload.format}`;
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = fileName;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            window.URL.revokeObjectURL(url);
            setShowExportModal(false);
            setToast({ show: true, message: "Books exported successfully.", type: "success" });
        } catch (error) {
            console.error("Export error:", error);
            alert(error.message || "Failed to export books.");
        } finally {
            setExporting(false);
        }
    };

    // Delete single book from table row action
    const handleTableDelete = async (bookId) => {
        if (!window.confirm("Are you sure you want to delete this book? This will permanently delete all physical copies.")) return;
        try {
            setLoading(true);
            const res = await adminService.deleteBook(bookId);
            if (res.success) {
                setToast({ show: true, message: "Book deleted successfully!", type: "success" });
                if (loadedBookId === bookId) {
                    handleClearForm();
                }
                fetchBooks();
            }
        } catch (err) {
            alert(err.message || "Failed to delete book.");
        } finally {
            setLoading(false);
        }
    };

    const processedBooks = [...books].sort((a, b) => {
        const getFirstNum = (str) => {
            const match = String(str || "").match(/\d+/);
            return match ? Number(match[0]) : Infinity;
        };
        const numA = getFirstNum(a.accessionNumbers);
        const numB = getFirstNum(b.accessionNumbers);
        if (numA === Infinity && numB === Infinity) return 0;
        return numA - numB;
    });
    // --- Advanced / Controls & Links helpers ---
    const addLinkedPart = () => {
        const v = linkInput.trim();
        if (!v || form.linkedParts.includes(v)) return;
        setForm(prev => ({ ...prev, linkedParts: [...prev.linkedParts, v] }));
        setLinkInput("");
    };
    const removeLinkedPart = () => {
        if (!linkSelected) return;
        setForm(prev => ({ ...prev, linkedParts: prev.linkedParts.filter(a => a !== linkSelected) }));
        setLinkSelected("");
    };
    const addBookmark = () => {
        const acc = bmAccession.trim();
        if (!acc) return;
        setForm(prev => ({ ...prev, bookmarks: [...prev.bookmarks, { accessionNo: acc, notes: bmNotes.trim() }] }));
        setBmAccession("");
        setBmNotes("");
    };
    const removeBookmark = (idx) => setForm(prev => ({ ...prev, bookmarks: prev.bookmarks.filter((_, i) => i !== idx) }));


    const set = (k, v) => setForm(p => ({ ...p, [k]: v }));
    const text = (label, k, extra = {}, after) => (
        <label className="lw-row" key={k}><span>{label}</span><input {...extra} value={form[k] ?? ""} onChange={e => set(k, e.target.value)} />{after}</label>
    );
    const pick = (label, k, opts, fallback = "") => (
        <label className="lw-row"><span>{label}</span><select value={form[k] ?? ""} onChange={e => set(k, e.target.value)}>
            <option value="">{fallback || "Select"}</option>
            {opts.map(o => typeof o === "string" ? <option key={o}>{o}</option> : <option key={o.id} value={o.id}>{o.name}</option>)}
        </select></label>
    );
    const check = (label, k, disabled) => (
        <label className="lw-check" key={k}><input type="checkbox" disabled={disabled} checked={!!form[k]} onChange={e => set(k, e.target.checked)} />{label}</label>
    );
    const step = (dir) => {
        if (!processedBooks.length) return;
        const i = processedBooks.findIndex(b => b._id === loadedBookId);
        const next = i < 0 ? 0 : (i + dir + processedBooks.length) % processedBooks.length;
        handleRowSelect(processedBooks[next]._id);
    };
    const q = form.title.trim().toLowerCase();
    const matches = processedBooks.filter(b => isEditing || !q || b.title?.toLowerCase().includes(q)).slice(0, 50);

    return (
        <>
            {toast.show && <div className="lw-toast" data-type={toast.type}>{toast.message}</div>}

            <div className="lw">
                <div className="lw-title font-heading">Add / Edit Books</div>
                <div className="lw-bar">
                    <button className="lw-primary" onClick={() => setShowBulkModal(true)}>Bulk Upload</button>
                    <button onClick={() => setShowExportModal(true)}>Generate Report</button>
                    {searchStatus && <span>{searchStatus.message}</span>}
                </div>
                <div className="lw-head">
                    <label className="lw-row"><span className="lw-blue">Library</span><select className="lw-red"><option>MAIN LIBRARY</option></select></label>
                    <label className="lw-row"><span>Located at</span><select><option>MAIN LIBRARY</option></select></label>
                    <div className="lw-btns"><button title="Previous book" onClick={() => step(-1)}>&lt;&lt;&lt;</button><button title="Next book" onClick={() => step(1)}>&gt;&gt;&gt;</button></div>
                    <label className="lw-row"><span className="lw-blue">Accession No.</span>
                        <input ref={accessionInputRef} autoFocus value={searchAccession}
                            onChange={e => setSearchAccession(e.target.value.toUpperCase())}
                            onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); handleSearchByAccession(); e.currentTarget.select(); } }} />
                        <button type="button" className="lw-scan-trigger" title="Focus for USB barcode scanner" aria-label="Focus accession number for barcode scanner"
                            onClick={() => { accessionInputRef.current?.focus(); accessionInputRef.current?.select(); }}><ScanBarcode size={17}/></button>
                        <button type="button" title="Load this accession number" onClick={() => handleSearchByAccession()}>⚠</button>
                        <button type="button" onClick={async () => { await handleClearForm(); accessionInputRef.current?.focus(); }}>New !</button>
                    </label>
                    <div className="lw-wide">{text("Remarks", "remarks")}</div>
                </div>

                <div className="lw-tabs">
                    {[["basics", "Basics"], ["advanced", "Advanced..."], ["controls", "Controls & Links"]].map(([id, l]) =>
                        <button key={id} className={activeTab === id ? "on" : ""} onClick={() => setActiveTab(id)}>{l}</button>)}
                </div>
                <div className="lw-panel">
                    {activeTab === "basics" && <div className="lw-cols">
                        <div>
                            {text("Book Title", "title", {}, <b className="lw-red">✓</b>)}
                            {text("SubTitle", "subtitle", {}, <button type="button" title="Fancy title: also search in keywords" onClick={() => set("searchInKeyword", !form.searchInKeyword)}>{form.searchInKeyword ? "🔑✓" : "🔑"}</button>)}
                            {text("Author(s)", "author")}
                            {text("Call Number", "callNumber", {}, <button type="button" title="Classification number printed on the spine">?</button>)}
                            <div className="lw-pair">{check("Indian Edition", "indianEdition")}{text("Edition", "edition")}</div>
                            {pick("Publisher", "publisherId", masterData.publishers, form.publisher)}
                            {text("Place", "publicationPlace")}
                            <div className="lw-pair">{text("Year of Publishing", "year", { type: "number" })}{text("Price", "price", { type: "number" })}</div>
                            {pick("Price Name", "priceName", ["Rupees", "US Dollar", "Pound", "Euro"])}
                            <div className="lw-pair">{text("Conversion Rate", "conversionRate", { type: "number" })}{!isEditing && text("No. of Copies", "totalCopies", { type: "number", min: 1 })}</div>
                        </div>
                        <div>
                            <div className="lw-grid">
                                <table><thead><tr><th>Acc. No</th><th>Title</th><th>Author</th></tr></thead>
                                    <tbody>{matches.map(b => <tr key={b._id} className={b._id === loadedBookId ? "sel" : ""} onClick={() => handleRowSelect(b._id)}>
                                        <td>{String(b.accessionNumbers || "").split(",")[0]}</td><td>{b.title}</td><td>{b.author}</td></tr>)}</tbody></table>
                            </div>
                            {text("Series", "series")}
                            <div className="lw-pair">{text("Content Pages", "contentPages", { type: "number" })}{text("TextPages", "textPages", { type: "number" })}</div>
                            {text("Acquisition Date", "purchaseDate", { type: "date" })}
                            {pick("Department", "departmentId", masterData.departments, form.department)}
                            {pick("Language", "languageId", masterData.languages, form.language)}
                            {text("Purchase Details", "invoiceNumber")}
                            {pick("Type of Issue", "issueType", ["Issuable", "Reference", "Overnight"])}
                        </div>
                    </div>}

                    {activeTab === "advanced" && <div className="lw-cols">
                        <div>
                            {text("Ctrl / Dept No", "controlNumber")}{text("ISBN", "isbn")}{text("issn(In. Series No.)", "issn")}
                            {pick("Subject", "subjectId", masterData.subjects, form.subject)}
                            {text("Key Words", "keyword")}
                            {pick("Binding Type", "bindingType", ["Hard Bound", "Paperback", "Spiral"])}
                            {text("Originated From", "originatedFrom")}{text("Book size", "bookSize")}{text("Location(rack)", "shelfLocation")}
                        </div>
                        <div>
                            <fieldset><legend>Acquisition</legend>{text("Fund Source", "fundSource")}{check("Is Gift/Complementary", "giftBook")}{text("Gift / Complementary Note", "giftNote")}</fieldset>
                            {text("Editor / Compiler", "editor")}{text("Look Under", "lookUnder")}
                            {pick("Academic Info", "category", ["General", "Reference", "Textbook", "Research", "Journal"])}
                            <label className="lw-row"><span>Illustration</span><textarea rows={2} value={form.illustration} onChange={e => set("illustration", e.target.value)} /></label>
                        </div>
                    </div>}

                    {activeTab === "controls" && <>
                        <fieldset><legend>Control</legend><div className="lw-checks">
                            {check("Damaged / InBinding", "isDamaged")}{check("Dead Book", "isDead")}{check("Lost", "isLost", true)}{check("Trace on transaction", "traceOnTransaction")}
                            {check("Make Alert Notice For page Verification when return", "pageVerifyAlert")}{check("Search Also in Keyword during Title Search (Fancy Title)", "searchInKeyword")}
                        </div></fieldset>
                        <div className="lw-cols">
                            <fieldset><legend>Link Books</legend>
                                <label className="lw-row"><span>Accession Number of other Parts</span><input value={linkInput} onChange={e => setLinkInput(e.target.value.toUpperCase())} onKeyDown={e => e.key === "Enter" && addLinkedPart()} /></label>
                                <select size={4} value={linkSelected} onChange={e => setLinkSelected(e.target.value)}>{form.linkedParts.map(a => <option key={a}>{a}</option>)}</select>
                                <div className="lw-btns"><button onClick={addLinkedPart}>Add &gt;&gt;</button><button onClick={removeLinkedPart}>&lt;&lt; Remove</button></div>
                            </fieldset>
                            <div>{text("Plates", "plates")}{text("NB Material Code", "nbMaterialCode", {}, <button type="button" title="Non-book material supplied with this book">?</button>)}</div>
                        </div>
                    </>}

                    {showInfo && <fieldset><legend>Additional Info</legend><div className="lw-cols">
                        <div>{pick("Vendor", "vendorId", masterData.vendors, form.vendor)}{text("Purchase Cost", "purchaseCost", { type: "number" })}</div>
                        <div>{isEditing && <>{pick("Copy Status", "status", ["Available", "Lost", "Damaged"])}<div className="lw-btns"><button onClick={() => setShowAddCopiesModal(true)}>Add Copies</button></div></>}</div>
                    </div></fieldset>}
                </div>

                <div className="lw-foot">
                    <fieldset><legend>Book Marks</legend>
                        <div className="lw-pair">
                            <div>
                                <label className="lw-row"><span>Accession No</span><input value={bmAccession} onChange={e => setBmAccession(e.target.value.toUpperCase())} /><button type="button" title="Add bookmark" onClick={addBookmark}>▶</button></label>
                                <label className="lw-row"><span>Notes</span><input value={bmNotes} onChange={e => setBmNotes(e.target.value)} /><button type="button" title="Remove last bookmark" onClick={() => removeBookmark(form.bookmarks.length - 1)}>◀</button></label>
                            </div>
                            <div className="lw-grid lw-small"><table><thead><tr><th>Accession No</th><th>Title / Notes</th></tr></thead>
                                <tbody>{form.bookmarks.map((m, i) => <tr key={i} title="Double-click to remove" onDoubleClick={() => removeBookmark(i)}><td>{m.accessionNo}</td><td>{m.notes}</td></tr>)}</tbody></table></div>
                        </div>
                    </fieldset>
                    <div className="lw-actions">
                        <button className="lw-save" disabled={isEditing || loading} onClick={handleSaveBook}>Save</button>
                        <button className="lw-blue-btn" disabled={!isEditing || loading} onClick={handleUpdateBook}>Modify</button>
                        <button className="lw-gray" onClick={handleClearForm}>Cancel</button>
                        <button className="lw-danger" disabled={!isEditing || loading} onClick={handleDeleteBook}><b>✕</b> Delete</button>
                        <button onClick={() => setShowInfo(v => !v)}><b className="lw-red">!</b> Additional Info</button>
                        <button onClick={fetchBooks}>Refresh</button>
                        <button onClick={() => navigate("/admin/dashboard")}>Exit</button>
                    </div>
                </div>
            </div>

            {/* Add Copies Modal */}
            {showAddCopiesModal && (
                <div style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1200, backdropFilter: 'blur(4px)' }}>
                    <div className="bg-white rounded-2xl shadow-2xl p-6 relative w-[90%] max-w-[450px]">
                        <button style={{ position: 'absolute', top: 16, right: 16, border: 'none', background: 'transparent', cursor: 'pointer' }} onClick={() => setShowAddCopiesModal(false)}>
                            <XCircle size={22} className="text-gray-400 hover:text-gray-600" />
                        </button>
                        <h2 className="text-lg font-bold text-gray-800 mb-4">Add Physical Copies</h2>
                        <div className="flex flex-col gap-4">
                            <div>
                                <label className="block text-xs font-semibold text-gray-600 mb-1">Number of copies to add *</label>
                                <input
                                    type="number"
                                    min="1"
                                    value={copiesForm.totalCopies}
                                    onChange={(e) => setCopiesForm({ ...copiesForm, totalCopies: e.target.value })}
                                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:bg-white outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-gray-600 mb-1">Starting Accession Number (Optional)</label>
                                <input
                                    type="text"
                                    placeholder="e.g. 1"
                                    value={copiesForm.startingAccessionNo}
                                    onChange={(e) => setCopiesForm({ ...copiesForm, startingAccessionNo: e.target.value.toUpperCase() })}
                                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:bg-white outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-gray-600 mb-1">Shelf Location</label>
                                <input
                                    type="text"
                                    placeholder="e.g. Shelf A-3"
                                    value={copiesForm.shelfLocation}
                                    onChange={(e) => setCopiesForm({ ...copiesForm, shelfLocation: e.target.value })}
                                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:bg-white outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-gray-600 mb-1">Issue Type</label>
                                <select
                                    value={copiesForm.issueType}
                                    onChange={(e) => setCopiesForm({ ...copiesForm, issueType: e.target.value })}
                                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:bg-white outline-none cursor-pointer"
                                >
                                    <option value="Issuable">Issuable</option>
                                    <option value="Reference">Reference</option>
                                    <option value="Overnight">Overnight</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-gray-600 mb-1">Purchase Date *</label>
                                <input
                                    type="date"
                                    value={copiesForm.purchaseDate}
                                    onChange={(e) => setCopiesForm({ ...copiesForm, purchaseDate: e.target.value })}
                                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 focus:bg-white outline-none"
                                />
                            </div>
                        </div>
                        <div className="flex justify-end gap-3 mt-6 border-t border-gray-100 pt-4">
                            <button
                                type="button"
                                onClick={() => setShowAddCopiesModal(false)}
                                className="px-4 py-2 border border-gray-200 rounded-lg text-xs font-semibold text-gray-600 hover:bg-gray-50 transition active:scale-95"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={handleAddCopiesSubmit}
                                className="px-4 py-2 bg-[#01898d] hover:bg-[#007074] text-white rounded-lg text-xs font-semibold transition active:scale-95"
                            >
                                Add Copies
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {showExportModal && (
                <ExportBooksModal
                    isOpen={showExportModal}
                    onClose={() => setShowExportModal(false)}
                    books={allBooks}
                    initialFilters={filters}
                    exporting={exporting}
                    onExport={handleExport}
                />
            )}

            {/* Excel bulk upload Modal */}
            {showBulkModal && (
                <BulkUploadModal
                    type="book"
                    onUpload={async (data) => {
                        try {
                            setLoading(true);
                            const res = await adminService.bulkUploadBooks(data);
                            if (res.success) {
                                fetchBooks();
                                setShowBulkModal(false);
                                setToast({ show: true, message: "Bulk upload successful!", type: "success" });
                                return res;
                            }
                            throw new Error(res.message || "Bulk upload failed");
                        } catch (err) {
                            const message = err?.message || "Bulk upload failed";
                            setToast({ show: true, message, type: "error" });
                            throw new Error(message);
                        } finally {
                            setLoading(false);
                        }
                    }}
                    onClose={() => setShowBulkModal(false)}
                />
            )}
        </>
    );
}
