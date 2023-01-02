const { Pool } = require('pg');

class BillingService {
    constructor(tenantId) {
        this.tenantId = tenantId;
        this.pool = new Pool({
            host: 'localhost',
            database: `tenant_${tenantId}`,
            user: 'postgres',
            password: 'password'
        });
    }

    async createSubscription(plan, paymentMethodId) {
        const result = await this.pool.query(
            `INSERT INTO subscriptions (plan, status, current_period_start, current_period_end)
             VALUES ($1, 'active', NOW(), NOW() + INTERVAL '30 days')
             RETURNING *`,
            [plan]
        );
        
        return result.rows[0];
    }

    async cancelSubscription(subscriptionId) {
        await this.pool.query(
            'UPDATE subscriptions SET status = $1, cancelled_at = NOW() WHERE id = $2',
            ['cancelled', subscriptionId]
        );
        
        return { success: true };
    }

    async getSubscription() {
        const result = await this.pool.query(
            'SELECT * FROM subscriptions WHERE status = $1 ORDER BY created_at DESC LIMIT 1',
            ['active']
        );
        
        return result.rows[0] || null;
    }

    async handleWebhook(event) {
        switch (event.type) {
            case 'invoice.payment_succeeded':
                await this.pool.query(
                    'UPDATE subscriptions SET status = $1 WHERE id = $2',
                    ['active', event.data.object.subscription_id]
                );
                break;
                
            case 'invoice.payment_failed':
                await this.pool.query(
                    'UPDATE subscriptions SET status = $1 WHERE id = $2',
                    ['past_due', event.data.object.subscription_id]
                );
                break;
                
            case 'customer.subscription.deleted':
                await this.pool.query(
                    'UPDATE subscriptions SET status = $1 WHERE id = $2',
                    ['cancelled', event.data.object.id]
                );
                break;
        }
        
        return { received: true };
    }

    async getUsageStats() {
        const result = await this.pool.query(`
            SELECT 
                (SELECT COUNT(*) FROM users) as total_users,
                (SELECT COUNT(*) FROM subscriptions WHERE status = 'active') as active_subscriptions
        `);
        
        return result.rows[0];
    }
}

module.exports = BillingService;
