
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const multer = require('multer');

require('dotenv').config();

const { connectDB } = require('../config/db');

const app = express();

// ==========================================
// Database Connection
// ==========================================
connectDB();

// ==========================================
// Middleware
// ==========================================
app.use(cors());

// Increased request size limit for bulk book uploads
app.use(express.json({ limit: '100mb' }));

app.use(express.urlencoded({
    extended: true,
    limit: '100mb'
}));

// ==========================================
// Uploads Directory
// ==========================================
const uploadsDir = path.join(
    __dirname,
    '..',
    'uploads',
    'profiles'
);

if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
}

// Serve uploaded profile photos
app.use(
    '/uploads',
    express.static(path.join(__dirname, '..', 'uploads'))
);

// ==========================================
// Multer Storage Configuration
// ==========================================
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadsDir);
    },

    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname);
        cb(null, `profile_${Date.now()}${ext}`);
    }
});

const upload = multer({
    storage,

    limits: {
        fileSize: 5 * 1024 * 1024
    },

    fileFilter: (req, file, cb) => {
        if (file.mimetype.startsWith('image/')) {
            cb(null, true);
        } else {
            cb(new Error('Only image files are allowed'));
        }
    }
});

// ==========================================
// Profile Photo Upload
// ==========================================
const { authenticateToken } = require('../middleware/auth');

const {
    Student,
    Faculty
} = require('../models/admin/adminmodels');

app.post(
    '/api/profile/upload-photo',
    authenticateToken,
    upload.single('photo'),
    async (req, res) => {
        try {
            if (req.user.role === 'student') {
                return res.status(403).json({
                    success: false,
                    message: 'Access Denied: Students cannot modify their profile. Contact the administrator for any corrections.'
                });
            }

            if (!req.file) {
                return res.status(400).json({
                    success: false,
                    message: 'No file uploaded'
                });
            }

            const { identifier } = req.body;

            const photoUrl = `/uploads/profiles/${req.file.filename}`;

            // Update student photo
            const student = await Student.findOne({
                where: { rollNo: identifier }
            });

            if (student) {
                student.photo = photoUrl;
                await student.save();

                return res.json({
                    success: true,
                    photoUrl
                });
            }

            // Update faculty photo
            const faculty = await Faculty.findOne({
                where: { employeeId: identifier }
            });

            if (faculty) {
                faculty.photo = photoUrl;
                await faculty.save();

                return res.json({
                    success: true,
                    photoUrl
                });
            }

            return res.status(404).json({
                success: false,
                message: 'User not found'
            });

        } catch (error) {
            console.error('Photo upload error:', error);

            return res.status(500).json({
                success: false,
                message: error.message || 'Upload failed'
            });
        }
    }
);

// ==========================================
// Invalid JSON Error Handler
// ==========================================
app.use((err, req, res, next) => {
    if (
        err instanceof SyntaxError &&
        err.status === 400 &&
        'body' in err
    ) {
        console.error('Invalid JSON payload:', err.message);

        return res.status(400).json({
            success: false,
            message: 'Invalid JSON payload'
        });
    }

    next(err);
});

// ==========================================
// Authentication Routes
// ==========================================
const authRoutes = require('../routes/authRoutes');

app.use('/api/auth', authRoutes);

// ==========================================
// Admin Routes
// ==========================================
const adminRoutes = require('../routes/admin/adminroutes');

app.use('/api/admin', adminRoutes);

// ==========================================
// Public Student / Faculty Routes
// ==========================================
const publicRoutes = require('../routes/publicRoutes');

app.use('/api', publicRoutes);

// ==========================================
// Root Endpoint
// ==========================================
app.get('/', (req, res) => {
    res.send('Library Management System Backend is running...');
});

// ==========================================
// Global Error Handler
// ==========================================
app.use((err, req, res, next) => {
    console.error('Backend Error:', err);

    if (err.type === 'entity.too.large') {
        return res.status(413).json({
            success: false,
            message: 'Upload data is too large. Please reduce the batch size.'
        });
    }

    res.status(err.status || 500).json({
        success: false,
        message: err.message || 'Internal Server Error'
    });
});

// ==========================================
// Export App
// ==========================================
module.exports = app;
