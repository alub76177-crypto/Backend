const express = require('express');
const pool = require('../db/pool');
const { verifyAdmin } = require('../middlewares/auth');

const router = express.Router();

// Create Micro Drama with First Episode (Atomic Transaction)
router.post('/api/admin/micro-dramas/with-episode', verifyAdmin, async (req, res) => {
  const { title, thumbnail_url, description, language, episode_number, stream_type, stream_url } = req.body;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const mdRes = await client.query(
      `INSERT INTO public.micro_dramas (title, thumbnail_url, description, language, is_published)
       VALUES ($1, $2, $3, $4, true) RETURNING id`,
      [title, thumbnail_url, description || null, language]
    );
    const microDramaId = mdRes.rows[0].id;
    const videoUrl = stream_type === 'alpha' ? null : stream_url;
    const alphaUrl = stream_type === 'alpha' ? stream_url : null;

    await client.query(
      `INSERT INTO public.micro_drama_episodes (micro_drama_id, episode_number, video_url, alpha_url)
       VALUES ($1, $2, $3, $4)`,
      [microDramaId, episode_number, videoUrl, alphaUrl]
    );
    await client.query('COMMIT');
    res.status(201).json({ id: microDramaId });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// List / Search Micro Dramas with Nested Episodes
router.get('/api/admin/micro-dramas', verifyAdmin, async (req, res) => {
  try {
    const { id, q, prefix, limit } = req.query;
    const params = [];
    const where = [];

    if (id) {
      params.push(id);
      where.push(`m.id = $${params.length}`);
    }
    if (prefix) {
      params.push(`${prefix}%`);
      where.push(`m.title ILIKE $${params.length}`);
    }
    if (q) {
      const words = q.trim().split(/\s+/).filter(Boolean);
      for (const w of words) {
        params.push(`%${w}%`);
        where.push(`m.title ILIKE $${params.length}`);
      }
    }

    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const orderClause = (prefix || q) ? 'ORDER BY m.title ASC' : 'ORDER BY m.created_at DESC';
    const limitVal = Math.min(parseInt(limit, 10) || 100, 200);
    params.push(limitVal);

    const sql = `
      SELECT m.id, m.title, m.thumbnail_url, m.description, m.language, m.is_published, m.created_at,
             COALESCE(
               json_agg(
                 json_build_object(
                   'id', e.id,
                   'episode_number', e.episode_number,
                   'video_url', e.video_url,
                   'alpha_url', e.alpha_url
                 ) ORDER BY e.episode_number ASC
               ) FILTER (WHERE e.id IS NOT NULL),
               '[]'::json
             ) AS micro_drama_episodes
      FROM public.micro_dramas m
      LEFT JOIN public.micro_drama_episodes e ON e.micro_drama_id = m.id
      ${whereClause}
      GROUP BY m.id
      ${orderClause}
      LIMIT $${params.length}
    `;

    const result = await pool.query(sql, params);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update Micro Drama (Edit or Publish/Unpublish)
router.patch('/api/admin/micro-dramas/:id', verifyAdmin, async (req, res) => {
  const { title, thumbnail_url, description, language, is_published } = req.body;
  try {
    const sets = [];
    const params = [];

    if (title !== undefined) { params.push(title); sets.push(`title = $${params.length}`); }
    if (thumbnail_url !== undefined) { params.push(thumbnail_url); sets.push(`thumbnail_url = $${params.length}`); }
    if (description !== undefined) { params.push(description); sets.push(`description = $${params.length}`); }
    if (language !== undefined) { params.push(language); sets.push(`language = $${params.length}`); }
    if (is_published !== undefined) { params.push(is_published); sets.push(`is_published = $${params.length}`); }

    if (sets.length === 0) return res.status(400).json({ error: 'No fields to update' });

    params.push(req.params.id);
    const result = await pool.query(
      `UPDATE public.micro_dramas SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING *`,
      params
    );
    res.json(result.rows[0] || {});
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete Micro Drama
router.delete('/api/admin/micro-dramas/:id', verifyAdmin, async (req, res) => {
  try {
    await pool.query('DELETE FROM public.micro_dramas WHERE id = $1', [req.params.id]);
    res.json({ message: 'Micro drama deleted', id: req.params.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Query Micro Drama Episodes
router.get('/api/admin/micro-drama-episodes', verifyAdmin, async (req, res) => {
  try {
    const { micro_drama_id, episode_number, limit } = req.query;
    const params = [];
    const where = [];

    if (micro_drama_id) {
      params.push(micro_drama_id);
      where.push(`micro_drama_id = $${params.length}`);
    }
    if (episode_number) {
      params.push(parseInt(episode_number, 10));
      where.push(`episode_number = $${params.length}`);
    }

    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const limitVal = Math.min(parseInt(limit, 10) || 100, 500);
    params.push(limitVal);

    const result = await pool.query(
      `SELECT id, micro_drama_id, episode_number, video_url, alpha_url
       FROM public.micro_drama_episodes
       ${whereClause}
       ORDER BY episode_number DESC
       LIMIT $${params.length}`,
      params
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Add Micro Drama Episode
router.post('/api/admin/micro-drama-episodes', verifyAdmin, async (req, res) => {
  const { micro_drama_id, episode_number, video_url, alpha_url } = req.body;
  try {
    const result = await pool.query(
      `INSERT INTO public.micro_drama_episodes (micro_drama_id, episode_number, video_url, alpha_url)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [micro_drama_id, episode_number, video_url || null, alpha_url || null]
    );
    res.status(201).json({ message: 'Episode added', data: result.rows[0] });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Edit Micro Drama Episode
router.patch('/api/admin/micro-drama-episodes/:id', verifyAdmin, async (req, res) => {
  const { episode_number, video_url, alpha_url } = req.body;
  try {
    const result = await pool.query(
      `UPDATE public.micro_drama_episodes
       SET episode_number = COALESCE($1, episode_number),
           video_url = $2,
           alpha_url = $3
       WHERE id = $4 RETURNING *`,
      [episode_number, video_url ?? null, alpha_url ?? null, req.params.id]
    );
    res.json({ message: 'Episode updated', data: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete Micro Drama Episode
router.delete('/api/admin/micro-drama-episodes/:id', verifyAdmin, async (req, res) => {
  try {
    await pool.query('DELETE FROM public.micro_drama_episodes WHERE id = $1', [req.params.id]);
    res.json({ message: 'Episode deleted', id: req.params.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
