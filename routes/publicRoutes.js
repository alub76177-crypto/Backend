const express = require('express');
const pool = require('../db/pool');

const router = express.Router();

// App ko TMDB token dene ka route (Guest aur Logged-in dono ke liye)
router.get('/api/config/tmdb', (req, res) => {
  const appSecret = req.headers['x-app-secret'];

  if (!appSecret || appSecret !== process.env.APP_SECRET) {
    return res.status(403).json({ error: 'Access Denied' });
  }

  const token = process.env.TMDB_API_READ_ACCESS_TOKEN;
  if (!token) {
    return res.status(500).json({ error: 'TMDB token not configured' });
  }

  res.json({ token });
});

router.get('/api/home', async (req, res) => {
  try {
    const [banners, contents, microDramas, anime] = await Promise.all([
      pool.query('SELECT * FROM public.banners ORDER BY banner_number ASC'),
      pool.query('SELECT * FROM public.contents WHERE is_published = true ORDER BY created_at DESC'),
      pool.query('SELECT * FROM public.micro_dramas WHERE is_published = true ORDER BY created_at DESC'),
      pool.query('SELECT * FROM public.anime WHERE is_published = true ORDER BY created_at DESC')
    ]);
    res.json({
      banners: banners.rows,
      contents: contents.rows,
      micro_dramas: microDramas.rows,
      anime: anime.rows
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

router.get('/api/banners', async (req, res) => {
  const result = await pool.query('SELECT * FROM public.banners ORDER BY banner_number ASC');
  res.json(result.rows);
});

router.get('/api/contents', async (req, res) => {
  const result = await pool.query('SELECT * FROM public.contents WHERE is_published = true ORDER BY created_at DESC');
  res.json(result.rows);
});

router.get('/api/contents/:id/episodes', async (req, res) => {
  const result = await pool.query(
    'SELECT * FROM public.episodes WHERE drama_id = $1 ORDER BY season_number ASC, episode_number ASC',
    [req.params.id]
  );
  res.json(result.rows);
});

router.get('/api/micro-dramas', async (req, res) => {
  const result = await pool.query('SELECT * FROM public.micro_dramas WHERE is_published = true ORDER BY created_at DESC');
  res.json(result.rows);
});

router.get('/api/micro-dramas/:id/episodes', async (req, res) => {
  const result = await pool.query(
    'SELECT * FROM public.micro_drama_episodes WHERE micro_drama_id = $1 ORDER BY episode_number ASC',
    [req.params.id]
  );
  res.json(result.rows);
});

router.get('/api/anime', async (req, res) => {
  const result = await pool.query('SELECT * FROM public.anime WHERE is_published = true ORDER BY created_at DESC');
  res.json(result.rows);
});

router.get('/api/anime/:id/episodes', async (req, res) => {
  const result = await pool.query(
    'SELECT * FROM public.anime_episodes WHERE anime_id = $1 ORDER BY season_number ASC, episode_number ASC',
    [req.params.id]
  );
  res.json(result.rows);
});

module.exports = router;
