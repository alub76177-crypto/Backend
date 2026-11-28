const jwt = require('jsonwebtoken');
const pool = require('../db/pool');

// Normal logged-in user ke liye guard
const verifyToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Access Denied' });

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch (err) {
    res.status(401).json({ error: 'Access Denied' });
  }
};

// Admin App ke liye 3-layer guard (Secret + JWT + DB check)
const verifyAdmin = async (req, res, next) => {
  try {
    const adminSecret = req.headers['x-admin-secret'];
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!adminSecret || adminSecret !== process.env.ADMIN_SECRET || !token) {
      return res.status(403).json({ error: 'Access Denied' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (!decoded.isAdmin) return res.status(403).json({ error: 'Access Denied' });

    const result = await pool.query(
      'SELECT role, is_active FROM public.admin_users WHERE user_id = $1',
      [decoded.id]
    );

    if (result.rows.length === 0 || !result.rows[0].is_active) {
      return res.status(403).json({ error: 'Access Denied' });
    }

    req.admin = { id: decoded.id, email: decoded.email, role: result.rows[0].role };
    next();
  } catch (err) {
    res.status(403).json({ error: 'Access Denied' });
  }
};

module.exports = { verifyToken, verifyAdmin };
