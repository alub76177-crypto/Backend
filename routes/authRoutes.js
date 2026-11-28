const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../db/pool');

const router = express.Router();

// Admin Login
router.post('/api/admin/login', async (req, res) => {
  const { email, password } = req.body;
  const adminSecret = req.headers['x-admin-secret'];

  if (!adminSecret || adminSecret !== process.env.ADMIN_SECRET) {
    return res.status(403).json({ error: 'Access Denied' });
  }
  if (!email || !password) {
    return res.status(400).json({ error: 'Incorrect email or password' });
  }

  try {
    const result = await pool.query(
      `SELECT u.id, u.email, u.password_hash, a.role, a.is_active
       FROM public.users u
       INNER JOIN public.admin_users a ON u.id = a.user_id
       WHERE u.email = $1`,
      [email.trim().toLowerCase()]
    );

    if (result.rows.length === 0 || !result.rows[0].password_hash || !result.rows[0].is_active) {
      return res.status(401).json({ error: 'Incorrect email or password' });
    }

    const adminUser = result.rows[0];
    const isMatch = await bcrypt.compare(password, adminUser.password_hash);
    if (!isMatch) return res.status(401).json({ error: 'Incorrect email or password' });

    const token = jwt.sign(
      { id: adminUser.id, email: adminUser.email, role: adminUser.role, isAdmin: true },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      message: 'Admin login successful',
      token,
      admin: { id: adminUser.id, email: adminUser.email, role: adminUser.role }
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// User Signup
router.post('/api/auth/signup', async (req, res) => {
  const { email, password, username } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required.' });

  const cleanEmail = email.trim().toLowerCase();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const existing = await client.query('SELECT id FROM public.users WHERE email = $1', [cleanEmail]);
    if (existing.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'This email is already registered. Please log in.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const userRes = await client.query(
      'INSERT INTO public.users (email, password_hash, is_verified) VALUES ($1, $2, true) RETURNING id, email, created_at',
      [cleanEmail, passwordHash]
    );
    const newUser = userRes.rows[0];
    const finalUsername = username && username.trim() !== '' ? username.trim() : cleanEmail.split('@')[0];

    const profRes = await client.query(
      'INSERT INTO public.profiles (id, username) VALUES ($1, $2) RETURNING public_uid, username',
      [newUser.id, finalUsername]
    );
    await client.query('COMMIT');

    const token = jwt.sign({ id: newUser.id, email: newUser.email }, process.env.JWT_SECRET, { expiresIn: '30d' });
    res.status(201).json({
      message: 'Account created successfully',
      token,
      user: { ...newUser, ...profRes.rows[0] }
    });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: 'Signup failed' });
  } finally {
    client.release();
  }
});

// User Login
router.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Incorrect email or password' });

  try {
    const result = await pool.query(
      `SELECT u.id, u.email, u.password_hash, u.created_at, p.public_uid, p.username
       FROM public.users u LEFT JOIN public.profiles p ON u.id = p.id WHERE u.email = $1`,
      [email.trim().toLowerCase()]
    );

    if (result.rows.length === 0 || !result.rows[0].password_hash) {
      return res.status(401).json({ error: 'Incorrect email or password' });
    }

    const user = result.rows[0];
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) return res.status(401).json({ error: 'Incorrect email or password' });

    const token = jwt.sign({ id: user.id, email: user.email }, process.env.JWT_SECRET, { expiresIn: '30d' });
    res.json({
      message: 'Login successful',
      token,
      user: { id: user.id, email: user.email, public_uid: user.public_uid, username: user.username, created_at: user.created_at }
    });
  } catch (err) {
    res.status(500).json({ error: 'Login failed' });
  }
});

module.exports = router;
