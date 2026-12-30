// Adds the columns used by the Advanced and Controls & Links tabs (Admin > Books).
// Safe to run more than once. Usage:  node scripts/add_book_advanced_columns.js  (from the Backend folder)
const { sequelize } = require('../config/db');
const { DataTypes } = require('sequelize');

const columns = {
    series: { type: DataTypes.STRING(255), allowNull: true },
    price_name: { type: DataTypes.STRING(50), allowNull: true },
    conversion_rate: { type: DataTypes.STRING(30), allowNull: true },
    issn: { type: DataTypes.STRING(50), allowNull: true },
    originated_from: { type: DataTypes.STRING(255), allowNull: true },
    book_size: { type: DataTypes.STRING(50), allowNull: true },
    editor: { type: DataTypes.STRING(255), allowNull: true },
    look_under: { type: DataTypes.STRING(255), allowNull: true },
    illustration: { type: DataTypes.TEXT, allowNull: true },
    is_damaged: { type: DataTypes.BOOLEAN, defaultValue: false },
    is_lost: { type: DataTypes.BOOLEAN, defaultValue: false },
    trace_on_transaction: { type: DataTypes.BOOLEAN, defaultValue: false },
    page_verify_alert: { type: DataTypes.BOOLEAN, defaultValue: false },
    search_in_keyword: { type: DataTypes.BOOLEAN, defaultValue: false },
    plates: { type: DataTypes.STRING(255), allowNull: true },
    nb_material_code: { type: DataTypes.STRING(100), allowNull: true },
    linked_parts: { type: DataTypes.TEXT, allowNull: true },
    bookmarks: { type: DataTypes.TEXT, allowNull: true }
};

async function run() {
    const qi = sequelize.getQueryInterface();
    try {
        for (const [name, def] of Object.entries(columns)) {
            try {
                await qi.addColumn('books', name, def);
                console.log(`Added column: ${name}`);
            } catch (e) {
                if (e.message && e.message.includes('Duplicate column name')) console.log(`Exists: ${name}`);
                else throw e;
            }
        }
        console.log('Done.');
    } catch (e) {
        console.error(e);
    } finally {
        process.exit();
    }
}

run();
