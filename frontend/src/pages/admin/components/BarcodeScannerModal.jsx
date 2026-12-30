import { useEffect, useRef, useState } from "react";
import {
    AlertCircle,
    Camera,
    ImagePlus,
    Keyboard,
    ScanBarcode,
    SwitchCamera,
    X,
} from "lucide-react";
import {
    BarcodeFormat,
    BinaryBitmap,
    DecodeHintType,
    GlobalHistogramBinarizer,
    HTMLCanvasElementLuminanceSource,
    HybridBinarizer,
    MultiFormatReader,
} from "@zxing/library";

const DETECTOR_FORMATS = [
    "code_128",
    "code_39",
    "code_93",
    "codabar",
    "ean_13",
    "ean_8",
    "upc_a",
    "upc_e",
    "itf",
    "qr_code",
    "data_matrix",
];

const ZXING_FORMATS = [
    BarcodeFormat.CODE_128,
    BarcodeFormat.CODE_39,
    BarcodeFormat.CODE_93,
    BarcodeFormat.CODABAR,
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.UPC_A,
    BarcodeFormat.UPC_E,
    BarcodeFormat.ITF,
    BarcodeFormat.QR_CODE,
    BarcodeFormat.DATA_MATRIX,
];

function createZxingReader() {
    const hints = new Map();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, ZXING_FORMATS);
    hints.set(DecodeHintType.TRY_HARDER, true);
    const reader = new MultiFormatReader();
    reader.setHints(hints);
    return reader;
}

function tryDecodeCanvas(reader, canvas) {
    const source = new HTMLCanvasElementLuminanceSource(canvas);
    try {
        const hybridResult = reader.decode(new BinaryBitmap(new HybridBinarizer(source)));
        if (hybridResult?.getText) return hybridResult.getText();
    } catch {
        // Fallback to global histogram binarizer, which often handles 1D webcam bars better
    }

    try {
        const globalResult = reader.decode(new BinaryBitmap(new GlobalHistogramBinarizer(source)));
        if (globalResult?.getText) return globalResult.getText();
    } catch {
        // No barcode found in this pass
    }

    return null;
}

function drawRotatedCanvas(sourceCanvas, targetCanvas, degrees) {
    const radians = (degrees * Math.PI) / 180;
    const swap = degrees === 90 || degrees === 270;
    targetCanvas.width = swap ? sourceCanvas.height : sourceCanvas.width;
    targetCanvas.height = swap ? sourceCanvas.width : sourceCanvas.height;
    const ctx = targetCanvas.getContext("2d", { willReadFrequently: true });
    ctx.save();
    ctx.translate(targetCanvas.width / 2, targetCanvas.height / 2);
    ctx.rotate(radians);
    ctx.drawImage(sourceCanvas, -sourceCanvas.width / 2, -sourceCanvas.height / 2);
    ctx.restore();
}

async function decodeCanvasMultiPass(reader, fullCanvas, cropCanvas, rotateCanvas, includeRotated) {
    // Pass 1: full frame
    const fullMatch = tryDecodeCanvas(reader, fullCanvas);
    if (fullMatch) return fullMatch;

    // Pass 2: center scan-box crop (higher effective contrast on 1D barcodes)
    const cropW = Math.max(1, Math.floor(fullCanvas.width * 0.8));
    const cropH = Math.max(1, Math.floor(fullCanvas.height * 0.55));
    const cropX = Math.floor((fullCanvas.width - cropW) / 2);
    const cropY = Math.floor((fullCanvas.height - cropH) / 2);
    cropCanvas.width = cropW;
    cropCanvas.height = cropH;
    const cropCtx = cropCanvas.getContext("2d", { willReadFrequently: true });
    cropCtx.drawImage(fullCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

    const cropMatch = tryDecodeCanvas(reader, cropCanvas);
    if (cropMatch) return cropMatch;

    // Pass 3: rotated 90 degrees for vertically held barcodes
    if (includeRotated) {
        drawRotatedCanvas(cropCanvas, rotateCanvas, 90);
        const rotMatch = tryDecodeCanvas(reader, rotateCanvas);
        if (rotMatch) return rotMatch;
    }

    // Pass 4: native BarcodeDetector if supported
    if ("BarcodeDetector" in window) {
        try {
            let formats = DETECTOR_FORMATS;
            if (typeof window.BarcodeDetector.getSupportedFormats === "function") {
                const supported = await window.BarcodeDetector.getSupportedFormats();
                const filtered = DETECTOR_FORMATS.filter((f) => supported.includes(f));
                if (filtered.length > 0) formats = filtered;
            }
            const detector = new window.BarcodeDetector({ formats });
            const detected = await detector.detect(fullCanvas);
            if (detected?.length > 0 && detected[0].rawValue) {
                return detected[0].rawValue;
            }
        } catch {
            // Ignore native detector errors
        }
    }

    return null;
}

function ScannerDialogContent({
    onClose,
    onScan,
    title,
    subtitle,
    placeholder,
    facingMode,
    selectedDeviceId,
    onSelectDevice,
    onToggleFacingMode,
}) {
    const videoRef = useRef(null);
    const streamRef = useRef(null);
    const intervalRef = useRef(null);
    const hasScannedRef = useRef(false);
    const tickCountRef = useRef(0);
    const readerRef = useRef(null);
    const fileInputRef = useRef(null);
    const onScanRef = useRef(onScan);
    const onCloseRef = useRef(onClose);

    useEffect(() => {
        onScanRef.current = onScan;
        onCloseRef.current = onClose;
    }, [onScan, onClose]);

    const [cameras, setCameras] = useState([]);
    const [cameraStatus, setCameraStatus] = useState("initializing"); // initializing | active | error
    const [resolutionText, setResolutionText] = useState("");
    const [errorMessage, setErrorMessage] = useState("");
    const [uploadStatus, setUploadStatus] = useState("");
    const [manualCode, setManualCode] = useState("");

    const stopScanner = () => {
        if (intervalRef.current) {
            clearInterval(intervalRef.current);
            intervalRef.current = null;
        }
        if (streamRef.current) {
            streamRef.current.getTracks().forEach((track) => track.stop());
            streamRef.current = null;
        }
        if (videoRef.current) {
            videoRef.current.srcObject = null;
        }
    };

    const emitDetectedCode = (rawCode) => {
        const cleaned = String(rawCode || "").trim();
        if (!cleaned || hasScannedRef.current) return;
        hasScannedRef.current = true;
        stopScanner();
        onScanRef.current(cleaned);
        onCloseRef.current();
    };

    useEffect(() => {
        let cancelled = false;
        hasScannedRef.current = false;
        tickCountRef.current = 0;
        readerRef.current = createZxingReader();

        const fullCanvas = document.createElement("canvas");
        const cropCanvas = document.createElement("canvas");
        const rotateCanvas = document.createElement("canvas");

        const startCameraScanner = async () => {
            if (!navigator.mediaDevices?.getUserMedia) {
                setCameraStatus("error");
                setErrorMessage("Camera access is not supported in this browser or requires HTTPS / localhost.");
                return;
            }

            try {
                const videoConstraint = selectedDeviceId
                    ? { deviceId: { exact: selectedDeviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
                    : { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 720 } };

                const stream = await navigator.mediaDevices.getUserMedia({
                    video: videoConstraint,
                    audio: false,
                });

                if (cancelled) {
                    stream.getTracks().forEach((track) => track.stop());
                    return;
                }

                streamRef.current = stream;

                // Try enabling continuous autofocus when supported by the webcam
                const [videoTrack] = stream.getVideoTracks();
                if (videoTrack?.getCapabilities && videoTrack?.applyConstraints) {
                    try {
                        const caps = videoTrack.getCapabilities();
                        if (Array.isArray(caps.focusMode) && caps.focusMode.includes("continuous")) {
                            await videoTrack.applyConstraints({ advanced: [{ focusMode: "continuous" }] });
                        }
                    } catch {
                        // Ignore unsupported focus constraints
                    }
                }

                if (navigator.mediaDevices?.enumerateDevices) {
                    try {
                        const devices = await navigator.mediaDevices.enumerateDevices();
                        if (!cancelled) {
                            setCameras(devices.filter((d) => d.kind === "videoinput"));
                        }
                    } catch {
                        // Ignore device enumeration errors
                    }
                }

                if (videoRef.current) {
                    videoRef.current.srcObject = stream;
                    await videoRef.current.play();
                    const vw = videoRef.current.videoWidth;
                    const vh = videoRef.current.videoHeight;
                    if (!cancelled && vw && vh) {
                        setResolutionText(`${vw}×${vh}`);
                    }
                }

                if (!cancelled) {
                    setCameraStatus("active");
                }

                let decodingFrame = false;
                intervalRef.current = setInterval(async () => {
                    if (
                        cancelled ||
                        hasScannedRef.current ||
                        decodingFrame ||
                        !videoRef.current ||
                        videoRef.current.readyState < 2 ||
                        !videoRef.current.videoWidth
                    ) {
                        return;
                    }

                    decodingFrame = true;
                    try {
                        const vw = videoRef.current.videoWidth;
                        const vh = videoRef.current.videoHeight;
                        const scale = Math.min(1, 960 / vw);
                        fullCanvas.width = Math.max(1, Math.round(vw * scale));
                        fullCanvas.height = Math.max(1, Math.round(vh * scale));
                        const ctx = fullCanvas.getContext("2d", { willReadFrequently: true });
                        ctx.drawImage(videoRef.current, 0, 0, fullCanvas.width, fullCanvas.height);

                        tickCountRef.current += 1;
                        const includeRotated = tickCountRef.current % 3 === 0;
                        const decoded = await decodeCanvasMultiPass(
                            readerRef.current,
                            fullCanvas,
                            cropCanvas,
                            rotateCanvas,
                            includeRotated
                        );
                        if (!cancelled && decoded) {
                            emitDetectedCode(decoded);
                        }
                    } catch {
                        // Ignore transient decode errors
                    } finally {
                        decodingFrame = false;
                    }
                }, 160);
            } catch (err) {
                if (cancelled) return;
                setCameraStatus("error");
                setErrorMessage(
                    err?.name === "NotAllowedError"
                        ? "Camera permission denied. Allow camera access or use Upload Photo / USB barcode scanner below."
                        : err?.message || "Unable to start camera. You can still upload a photo or use a USB scanner below."
                );
            }
        };

        startCameraScanner();

        return () => {
            cancelled = true;
            stopScanner();
        };
    }, [facingMode, selectedDeviceId]);

    const handleImageUpload = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;

        setUploadStatus("Scanning image...");
        try {
            const imgUrl = URL.createObjectURL(file);
            const img = await new Promise((resolve, reject) => {
                const el = new Image();
                el.onload = () => resolve(el);
                el.onerror = () => reject(new Error("Could not load selected image."));
                el.src = imgUrl;
            });
            URL.revokeObjectURL(imgUrl);

            const fullCanvas = document.createElement("canvas");
            const cropCanvas = document.createElement("canvas");
            const rotateCanvas = document.createElement("canvas");
            const scale = Math.min(1, 1400 / img.width);
            fullCanvas.width = Math.max(1, Math.round(img.width * scale));
            fullCanvas.height = Math.max(1, Math.round(img.height * scale));
            const ctx = fullCanvas.getContext("2d", { willReadFrequently: true });
            ctx.drawImage(img, 0, 0, fullCanvas.width, fullCanvas.height);

            const reader = readerRef.current || createZxingReader();
            const decoded =
                (await decodeCanvasMultiPass(reader, fullCanvas, cropCanvas, rotateCanvas, true)) ||
                (() => {
                    drawRotatedCanvas(fullCanvas, rotateCanvas, 90);
                    return tryDecodeCanvas(reader, rotateCanvas);
                })();

            if (decoded) {
                setUploadStatus("");
                emitDetectedCode(decoded);
            } else {
                setUploadStatus("No barcode found in image. Try a clearer close-up photo or use USB/manual input.");
            }
        } catch (err) {
            setUploadStatus(err?.message || "Failed to read image.");
        }
    };

    const handleManualSubmit = (e) => {
        e.preventDefault();
        if (!manualCode.trim()) return;
        emitDetectedCode(manualCode);
    };

    return (
        <div className="fixed inset-0 z-[1300] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-gray-100">
                {/* Header */}
                <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 bg-gray-50/70">
                    <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-[#790c0c]/10 text-[#790c0c] flex items-center justify-center">
                            <ScanBarcode size={19} />
                        </div>
                        <div>
                            <h3 className="text-sm font-bold text-gray-900">{title}</h3>
                            <p className="text-[11px] text-gray-500">{subtitle}</p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => {
                            stopScanner();
                            onClose();
                        }}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition cursor-pointer"
                        aria-label="Close scanner"
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* Camera Preview */}
                <div className="p-5 space-y-3">
                    {cameras.length > 1 && (
                        <div className="flex items-center gap-2">
                            <label className="text-[11px] font-bold text-gray-600 shrink-0">Camera:</label>
                            <select
                                value={selectedDeviceId}
                                onChange={(e) => onSelectDevice(e.target.value)}
                                className="flex-1 px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs bg-white outline-none focus:border-[#790c0c]"
                            >
                                <option value="">Auto ({facingMode === "environment" ? "Back" : "Front"})</option>
                                {cameras.map((cam, idx) => (
                                    <option key={cam.deviceId || idx} value={cam.deviceId}>
                                        {cam.label || `Camera ${idx + 1}`}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    <div className="relative rounded-xl overflow-hidden bg-gray-950 aspect-[4/3] flex items-center justify-center border border-gray-200">
                        <video
                            ref={videoRef}
                            className={`w-full h-full object-cover ${cameraStatus === "active" ? "opacity-100" : "opacity-0"}`}
                            playsInline
                            muted
                        />

                        {cameraStatus === "active" && (
                            <>
                                {/* Scan target overlay */}
                                <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                                    <div className="w-4/5 h-1/2 border-2 border-white/85 rounded-xl shadow-[0_0_0_9999px_rgba(0,0,0,0.35)] relative">
                                        <div className="absolute left-2 right-2 top-1/2 -translate-y-1/2 h-0.5 bg-red-500/90 animate-pulse" />
                                    </div>
                                </div>
                                <div className="absolute top-2.5 left-2.5 bg-black/60 text-white text-[10px] font-semibold px-2.5 py-1 rounded-md">
                                    Scanning{resolutionText ? ` (${resolutionText})` : ""}...
                                </div>
                                <button
                                    type="button"
                                    onClick={onToggleFacingMode}
                                    className="absolute bottom-3 right-3 bg-black/60 hover:bg-black/80 text-white text-[11px] font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition cursor-pointer"
                                >
                                    <SwitchCamera size={14} /> Switch Camera
                                </button>
                            </>
                        )}

                        {cameraStatus === "initializing" && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center text-white/80 gap-2">
                                <Camera size={28} className="animate-pulse" />
                                <span className="text-xs font-medium">Starting camera...</span>
                            </div>
                        )}

                        {cameraStatus === "error" && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-5 text-gray-200 gap-2">
                                <AlertCircle size={28} className="text-amber-400" />
                                <p className="text-xs leading-relaxed max-w-xs">{errorMessage}</p>
                            </div>
                        )}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-gray-500">
                        <span>Hold barcode flat inside box with good light.</span>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handleImageUpload}
                            className="hidden"
                        />
                        <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 font-semibold transition cursor-pointer"
                        >
                            <ImagePlus size={14} /> Upload Photo
                        </button>
                    </div>

                    {uploadStatus && (
                        <p className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
                            {uploadStatus}
                        </p>
                    )}

                    {/* USB / Keyboard Scanner Fallback */}
                    <form onSubmit={handleManualSubmit} className="bg-gray-50 p-3 rounded-xl border border-gray-200 space-y-2">
                        <label className="flex items-center gap-1.5 text-[11px] font-bold text-gray-600 uppercase tracking-wider">
                            <Keyboard size={13} /> USB Barcode Scanner / Manual Input
                        </label>
                        <div className="flex gap-2">
                            <input
                                type="text"
                                value={manualCode}
                                onChange={(e) => setManualCode(e.target.value)}
                                placeholder={placeholder}
                                className="flex-1 px-3 py-2 bg-white border border-gray-200 rounded-lg text-xs font-semibold outline-none focus:border-[#790c0c]"
                            />
                            <button
                                type="submit"
                                disabled={!manualCode.trim()}
                                className="px-4 py-2 bg-[#790c0c] hover:bg-[#610a0a] disabled:bg-gray-200 disabled:text-gray-400 text-white text-xs font-bold rounded-lg transition cursor-pointer"
                            >
                                Apply
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    );
}

export default function BarcodeScannerModal({
    isOpen,
    onClose,
    onScan,
    title = "Scan Barcode",
    subtitle = "Point your camera at a barcode or scan using a USB barcode scanner.",
    placeholder = "USB scanner / manual barcode + Enter...",
}) {
    const [facingMode, setFacingMode] = useState("environment");
    const [selectedDeviceId, setSelectedDeviceId] = useState("");

    if (!isOpen) return null;

    return (
        <ScannerDialogContent
            key={`${facingMode}-${selectedDeviceId}`}
            onClose={onClose}
            onScan={onScan}
            title={title}
            subtitle={subtitle}
            placeholder={placeholder}
            facingMode={facingMode}
            selectedDeviceId={selectedDeviceId}
            onSelectDevice={(id) => setSelectedDeviceId(id)}
            onToggleFacingMode={() => {
                setSelectedDeviceId("");
                setFacingMode((prev) => (prev === "environment" ? "user" : "environment"));
            }}
        />
    );
}
