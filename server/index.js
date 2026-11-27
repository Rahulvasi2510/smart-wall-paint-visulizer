require('dotenv').config();

const cors = require('cors');
const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { randomBytes } = require('node:crypto');

const app = express();
const port = Number(process.env.PORT) || 3000;
const mongoUri = process.env.MONGODB_URI;
const jwtSecret = process.env.JWT_SECRET || randomBytes(32).toString('hex');
if (!process.env.JWT_SECRET && process.env.NODE_ENV === 'production') {
  throw new Error('JWT_SECRET must be set in production.');
}

app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:4200' }));
app.use(express.json({ limit: '1mb' }));

const colorSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 60 },
  hex: { type: String, required: true, uppercase: true, match: /^#[0-9A-F]{6}$/ },
  family: { type: String, default: 'Custom', trim: true, maxlength: 40 }
}, { timestamps: true });

const projectSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  colorName: { type: String, required: true, trim: true, maxlength: 60 },
  colorHex: { type: String, required: true, uppercase: true, match: /^#[0-9A-F]{6}$/ },
  imageName: { type: String, required: true, trim: true, maxlength: 180 },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['user', 'admin'], default: 'user' }
}, { timestamps: true });

const Color = mongoose.models.Color || mongoose.model('Color', colorSchema);
const Project = mongoose.models.Project || mongoose.model('Project', projectSchema);
const User = mongoose.models.User || mongoose.model('User', userSchema);
const defaultColors = [
  { name: 'Misty Morning', hex: '#D9DED2', family: 'Neutrals' },
  { name: 'Soft Sage', hex: '#A8B5A0', family: 'Greens' },
  { name: 'Terracotta Clay', hex: '#C77B62', family: 'Warm' },
  { name: 'Deep Ocean', hex: '#506C78', family: 'Blues' },
  { name: 'Buttercream', hex: '#E8D59D', family: 'Warm' },
  { name: 'Rose Dust', hex: '#C9918F', family: 'Warm' },
  { name: 'Quiet Lavender', hex: '#B4A9C3', family: 'Purples' },
  { name: 'Paper White', hex: '#F1EEE7', family: 'Neutrals' },
  { name: 'Forest Canopy', hex: '#637967', family: 'Greens' },
  { name: 'Midnight Ink', hex: '#37434E', family: 'Blues' },
  { name: 'Peach Fuzz', hex: '#E6B49A', family: 'Warm' },
  { name: 'Warm Stone', hex: '#B5AA9C', family: 'Neutrals' }
];
let databaseReady = false;
let nextColorId = 100;
let nextProjectId = 1;
let nextUserId = 1;
let memoryColors = defaultColors.map((color, index) => ({ _id: `default-${index + 1}`, ...color }));
let memoryProjects = [];
let memoryUsers = [];

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', database: databaseReady ? 'connected' : 'memory' });
});

app.post('/api/auth/register', async (req, res, next) => {
  const { name, email, password } = req.body || {};
  if (!validText(name, 80) || !validEmail(email) || !validPassword(password)) {
    return res.status(400).json({ error: 'Enter your name, a valid email address, and a password of at least 8 characters.' });
  }
  try {
    const normalizedEmail = email.trim().toLowerCase();
    const existing = databaseReady
      ? await User.findOne({ email: normalizedEmail })
      : memoryUsers.find((user) => user.email === normalizedEmail);
    if (existing) return res.status(409).json({ error: 'An account with this email already exists.' });
    const userDetails = {
      name: name.trim(),
      email: normalizedEmail,
      passwordHash: await bcrypt.hash(password, 12),
      role: 'user'
    };
    const saved = databaseReady
      ? await User.create(userDetails)
      : (memoryUsers.push({ _id: `user-${nextUserId++}`, ...userDetails }), memoryUsers[memoryUsers.length - 1]);
    res.status(201).json(createSession(saved));
  } catch (error) {
    next(error);
  }
});

app.post('/api/auth/login', async (req, res, next) => {
  const { email, password } = req.body || {};
  if (!validEmail(email) || typeof password !== 'string') {
    return res.status(400).json({ error: 'Enter a valid email address and password.' });
  }
  try {
    const normalizedEmail = email.trim().toLowerCase();
    const user = databaseReady
      ? await User.findOne({ email: normalizedEmail })
      : memoryUsers.find((item) => item.email === normalizedEmail);
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }
    res.json(createSession(user));
  } catch (error) {
    next(error);
  }
});

app.get('/api/auth/me', requireUser, (req, res) => {
  res.json(publicUser(req.user));
});

app.get('/api/colors', async (_req, res, next) => {
  try {
    const colors = databaseReady ? await Color.find().sort({ name: 1 }).lean() : memoryColors;
    res.json(colors);
  } catch (error) {
    next(error);
  }
});

app.post('/api/colors', requireAdmin, async (req, res, next) => {
  const { name, hex, family = 'Custom' } = req.body || {};
  if (!validText(name, 60) || !validHex(hex) || !validText(family, 40)) {
    return res.status(400).json({ error: 'Provide a color name, valid 6-digit HEX code, and category.' });
  }
  try {
    const color = databaseReady
      ? await Color.create({ name: name.trim(), hex: hex.toUpperCase(), family: family.trim() })
      : { _id: `custom-${nextColorId++}`, name: name.trim(), hex: hex.toUpperCase(), family: family.trim() };
    if (!databaseReady) memoryColors.push(color);
    res.status(201).json(color);
  } catch (error) {
    next(error);
  }
});

app.delete('/api/colors/:id', requireAdmin, async (req, res, next) => {
  try {
    if (databaseReady) {
      if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid color ID.' });
      const deleted = await Color.findByIdAndDelete(req.params.id);
      if (!deleted) return res.status(404).json({ error: 'Color not found.' });
    } else {
      const existing = memoryColors.length;
      memoryColors = memoryColors.filter((color) => color._id !== req.params.id);
      if (existing === memoryColors.length) return res.status(404).json({ error: 'Color not found.' });
    }
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.get('/api/projects', requireUser, async (req, res, next) => {
  try {
    const projects = databaseReady
      ? await Project.find({ owner: req.user._id }).sort({ createdAt: -1 }).lean()
      : memoryProjects.filter((project) => project.owner === req.user._id);
    res.json(projects);
  } catch (error) {
    next(error);
  }
});

app.post('/api/projects', requireUser, async (req, res, next) => {
  const { name, colorName, colorHex, imageName } = req.body || {};
  if (!validText(name, 100) || !validText(colorName, 60) || !validHex(colorHex) || !validText(imageName, 180)) {
    return res.status(400).json({ error: 'Project name, color details, and image name are required.' });
  }
  try {
    const project = databaseReady
      ? await Project.create({ name: name.trim(), colorName: colorName.trim(), colorHex: colorHex.toUpperCase(), imageName: imageName.trim(), owner: req.user._id })
      : {
          _id: `project-${nextProjectId++}`,
          owner: req.user._id,
          name: name.trim(),
          colorName: colorName.trim(),
          colorHex: colorHex.toUpperCase(),
          imageName: imageName.trim(),
          createdAt: new Date().toISOString()
        };
    if (!databaseReady) memoryProjects.unshift(project);
    res.status(201).json(project);
  } catch (error) {
    next(error);
  }
});

app.delete('/api/projects/:id', requireUser, async (req, res, next) => {
  try {
    if (databaseReady) {
      if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid project ID.' });
      const deleted = await Project.findOneAndDelete({ _id: req.params.id, owner: req.user._id });
      if (!deleted) return res.status(404).json({ error: 'Project not found.' });
    } else {
      const existing = memoryProjects.length;
      memoryProjects = memoryProjects.filter((project) => project._id !== req.params.id || project.owner !== req.user._id);
      if (existing === memoryProjects.length) return res.status(404).json({ error: 'Project not found.' });
    }
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.use((error, _req, res, _next) => {
  console.error(error);
  if (error.code === 11000) return res.status(409).json({ error: 'An account with this email already exists.' });
  res.status(500).json({ error: 'The server could not complete this request.' });
});

function validText(value, maxLength) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= maxLength;
}

function validHex(value) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

function validEmail(value) {
  return typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validPassword(value) {
  return typeof value === 'string' && value.length >= 8 && value.length <= 128;
}

function publicUser(user) {
  return { id: user._id.toString(), name: user.name, email: user.email, role: user.role };
}

function createSession(user) {
  const safeUser = publicUser(user);
  const token = jwt.sign(safeUser, jwtSecret, { expiresIn: '8h' });
  return { token, user: safeUser };
}

function requireUser(req, res, next) {
  const authorization = req.get('authorization') || '';
  const match = authorization.match(/^Bearer (.+)$/i);
  if (!match) return res.status(401).json({ error: 'Sign in to continue.' });
  try {
    req.user = jwt.verify(match[1], jwtSecret);
    next();
  } catch {
    res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
  }
}

function requireAdmin(req, res, next) {
  requireUser(req, res, (error) => {
    if (error) return next(error);
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Administrator access is required.' });
    next();
  });
}

async function start() {
  if (mongoUri) {
    try {
      await mongoose.connect(mongoUri);
      if (await Color.countDocuments() === 0) await Color.insertMany(defaultColors);
      databaseReady = true;
      console.log('Connected to MongoDB.');
    } catch (error) {
      console.error('MongoDB connection failed; API is using temporary in-memory data.', error.message);
    }
  } else {
    console.warn('MONGODB_URI is not set; API changes will only last until the server restarts.');
  }
  await configureAdmin();
  app.listen(port, () => console.log(`Huehouse API listening at http://localhost:${port}`));
}

async function configureAdmin() {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email && !password) return;
  if (!validEmail(email) || !validPassword(password) || password.length < 12) {
    throw new Error('Set a valid ADMIN_EMAIL and an ADMIN_PASSWORD of at least 12 characters.');
  }
  const normalizedEmail = email.trim().toLowerCase();
  const existing = databaseReady
    ? await User.findOne({ email: normalizedEmail })
    : memoryUsers.find((user) => user.email === normalizedEmail);
  const passwordHash = await bcrypt.hash(password, 12);
  if (existing) {
    existing.role = 'admin';
    existing.passwordHash = passwordHash;
    if (databaseReady) await existing.save();
    console.log(`Administrator credentials configured for ${normalizedEmail}.`);
    return;
  }
  const admin = {
    name: 'Administrator',
    email: normalizedEmail,
    passwordHash,
    role: 'admin'
  };
  if (databaseReady) await User.create(admin);
  else memoryUsers.push({ _id: `user-${nextUserId++}`, ...admin });
  console.log(`Configured administrator account for ${normalizedEmail}.`);
}

start();
