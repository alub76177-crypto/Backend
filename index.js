require('dotenv').config();
const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/authRoutes');
const publicRoutes = require('./routes/publicRoutes');
const adminRoutes = require('./routes/adminRoutes');
const microRoutes = require('./routes/microRoutes');
const animeRoutes = require('./routes/animeRoutes');

const app = express();
app.use(cors());
app.use(express.json());

// Sabhi route files ko app se jodna
app.use(authRoutes);
app.use(publicRoutes);
app.use(adminRoutes);
app.use(microRoutes);
app.use(animeRoutes);

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server chal raha hai: http://localhost:${PORT}`);
});
