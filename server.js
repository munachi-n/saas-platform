const express = require('express');
const TenantManager = require('./tenant-manager');
const AuthService = require('./auth-service');
const BillingService = require('./billing-service');

const app = express();
app.use(express.json());

const tenantManager = new TenantManager();

const rateLimitStore = new Map();

function rateLimiter(key, limit = 100, windowMs = 60000) {
    const now = Date.now();
    const windowStart = now - windowMs;
    
    if (!rateLimitStore.has(key)) {
        rateLimitStore.set(key, []);
    }
    
    const requests = rateLimitStore.get(key).filter(t => t > windowStart);
    rateLimitStore.set(key, requests);
    
    if (requests.length >= limit) {
        return false;
    }
    
    requests.push(now);
    return true;
}

app.use(async (req, res, next) => {
    const tenantId = req.headers['x-tenant-id'];
    
    if (!tenantId) {
        return res.status(400).json({ error: 'Tenant ID required' });
    }
    
    try {
        req.tenantPool = await tenantManager.getTenantPool(tenantId);
        next();
    } catch (error) {
        return res.status(404).json({ error: 'Tenant not found' });
    }
});

app.use((req, res, next) => {
    const clientIp = req.ip || req.connection.remoteAddress;
    
    if (!rateLimiter(clientIp)) {
        return res.status(429).json({ error: 'Rate limit exceeded' });
    }
    
    next();
});

app.post('/tenants', async (req, res) => {
    const { tenantId, name } = req.body;
    const result = await tenantManager.createTenant(tenantId, { name });
    res.json(result);
});

app.get('/tenants', async (req, res) => {
    const tenants = await tenantManager.listTenants();
    res.json({ tenants });
});

app.post('/auth/register', async (req, res) => {
    const { email, password, role } = req.body;
    const auth = new AuthService(req.tenantPool);
    
    try {
        const user = await auth.register(email, password, role);
        res.json({ user });
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
});

app.post('/auth/login', async (req, res) => {
    const { email, password } = req.body;
    const auth = new AuthService(req.tenantPool);
    
    try {
        const result = await auth.login(email, password);
        res.json(result);
    } catch (error) {
        res.status(401).json({ error: error.message });
    }
});

app.post('/billing/subscribe', async (req, res) => {
    const { plan, paymentMethodId } = req.body;
    const billing = new BillingService(req.headers['x-tenant-id']);
    
    const subscription = await billing.createSubscription(plan, paymentMethodId);
    res.json({ subscription });
});

app.get('/billing/subscription', async (req, res) => {
    const billing = new BillingService(req.headers['x-tenant-id']);
    const subscription = await billing.getSubscription();
    res.json({ subscription });
});

app.post('/webhooks/billing', async (req, res) => {
    const event = req.body;
    const billing = new BillingService(req.headers['x-tenant-id']);
    
    await billing.handleWebhook(event);
    res.json({ received: true });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`SaaS Platform running on port ${PORT}`));

module.exports = app;
