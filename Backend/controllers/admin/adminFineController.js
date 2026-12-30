const { Fine, Student, Faculty, Issue, Holiday } = require('../../models/admin/adminModels');
const { sendSuccess, sendError } = require('../../utils/adminResponse');
const { calculateDynamicFine } = require('../../utils/fineHelper');

exports.getFines = async (req, res) => {
    try {
        const { status, fromDate, toDate, field, keyword } = req.query;
        const { Op } = require('sequelize');

        let whereClause = {};
        if (status && status !== 'All' && status !== 'all') {
            whereClause.status = status;
        }

        if (fromDate && toDate) {
            whereClause.created_at = { [Op.between]: [fromDate + ' 00:00:00', toDate + ' 23:59:59'] };
        }

        const fines = await Fine.findAll({
            where: whereClause,
            include: [
                { model: Student, attributes: ['name', 'rollNo'] },
                { model: Faculty, attributes: ['name', 'employeeId'] }
            ],
            order: [['amount', 'DESC']]
        });

        const mappedFines = fines.map(fine => {
            let borrowerName = 'Unknown';
            let rollNo = '';
            if (fine.Student) {
                borrowerName = fine.Student.name;
                rollNo = fine.Student.rollNo;
            } else if (fine.Faculty) {
                borrowerName = fine.Faculty.name;
                rollNo = fine.Faculty.employeeId;
            }

            return {
                id: fine.id,
                name: borrowerName,
                rollNo: rollNo,
                type: fine.userType,
                amount: Number(fine.amount),
                reason: fine.reason,
                status: fine.status,
                createdAt: fine.created_at
            };
        });

        let dynamicFines = [];
        if (!status || status === 'Pending' || status === 'All' || status === 'all') {
            const activeIssues = await Issue.findAll({
                where: {
                    status: 'Issued'
                },
                include: [
                    { model: Student, attributes: ['name', 'rollNo'] },
                    { model: Faculty, attributes: ['name', 'employeeId'] }
                ]
            });
            const holidays = await Holiday.findAll();

            activeIssues.forEach(issue => {
                const { fineAmount, overdueDays } = calculateDynamicFine(issue, holidays);
                if (fineAmount > 0) {
                    let borrowerName = 'Unknown';
                    let type = 'Student';
                    let rollNo = '';
                    if (issue.Student) {
                        borrowerName = issue.Student.name;
                        type = 'Student';
                        rollNo = issue.Student.rollNo;
                    } else if (issue.Faculty) {
                        borrowerName = issue.Faculty.name;
                        type = 'Faculty';
                        rollNo = issue.Faculty.employeeId;
                    }
                    dynamicFines.push({
                        id: `dynamic-${issue.id}`,
                        name: borrowerName,
                        rollNo: rollNo,
                        type: type,
                        amount: fineAmount,
                        reason: 'Overdue (Active)',
                        status: 'Pending',
                        createdAt: issue.returnDate // use due date as createdAt
                    });
                }
            });
        }

        if (fromDate && toDate) {
            const start = new Date(fromDate + ' 00:00:00');
            const end = new Date(toDate + ' 23:59:59');
            dynamicFines = dynamicFines.filter(df => {
                const dfDate = new Date(df.createdAt);
                return dfDate >= start && dfDate <= end;
            });
        }

        let allFines = [...mappedFines, ...dynamicFines];

        if (keyword) {
            const kw = keyword.toLowerCase();
            allFines = allFines.filter(f => {
                if (field === 'name') {
                    return (f.name || '').toLowerCase().includes(kw);
                } else if (field === 'reason') {
                    return (f.reason || '').toLowerCase().includes(kw);
                } else if (field === 'rollNo') {
                    return (f.rollNo || '').toLowerCase().includes(kw);
                } else {
                    return (f.name || '').toLowerCase().includes(kw) ||
                           (f.reason || '').toLowerCase().includes(kw) ||
                           (f.rollNo || '').toLowerCase().includes(kw);
                }
            });
        }

        allFines.sort((a, b) => b.amount - a.amount);

        return sendSuccess(res, allFines, 'Fines fetched successfully');
    } catch (error) {
        console.error('getFines error:', error);
        return sendError(res, 'Error fetching fines', 500);
    }
};

exports.clearFine = async (req, res) => {
    const { id } = req.params;
    if (id && id.toString().startsWith('dynamic-')) {
        return sendError(res, 'Cannot clear fine for an active issue. The book must be returned first.', 400);
    }

    const transaction = await Fine.sequelize.transaction();
    try {
        const fine = await Fine.findByPk(id, { transaction });

        if (!fine) {
            await transaction.rollback();
            return sendError(res, 'Fine not found', 404);
        }

        if (fine.status === 'Paid') {
            await transaction.rollback();
            return sendError(res, 'Fine already cleared', 400);
        }

        fine.status = 'Paid';
        await fine.save({ transaction });

        await transaction.commit();
        return sendSuccess(res, fine, 'Fine cleared successfully');
    } catch (error) {
        await transaction.rollback();
        return sendError(res, 'Error clearing fine', 500);
    }
};


