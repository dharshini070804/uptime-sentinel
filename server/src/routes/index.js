const router = require('express').Router();
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const a = require('../controllers/authController');
const m = require('../controllers/monitorController');
const i = require('../controllers/incidentController');

router.get('/health', (req, res) => res.json({ status: 'ok' }));

router.post('/auth/register', validate(a.registerSchema), a.register);
router.post('/auth/login', validate(a.loginSchema), a.login);
router.get('/auth/me', auth, a.me);

router.use(auth); // everything below requires a logged-in user

router.get('/monitors', m.list);
router.post('/monitors', validate(m.createSchema), m.create);
router.get('/monitors/:id', m.getOne);
router.put('/monitors/:id', validate(m.updateSchema), m.update);
router.delete('/monitors/:id', m.remove);
router.post('/monitors/:id/check', m.checkNow);
router.get('/monitors/:id/checks', m.checks);
router.get('/monitors/:id/stats', m.stats);

router.get('/incidents', i.list);
router.get('/dashboard', i.dashboard);

module.exports = router;
