const { Pool } = require('pg');

class TenantManager {
    constructor() {
        this.masterPool = new Pool({
            host: 'localhost',
            database: 'saas_master',
            user: 'postgres',
            password: 'password'
        });
    }

    async createTenant(tenantId, config) {
        const dbName = `tenant_${tenantId}`;
        
        const client = await this.masterPool.connect();
        try {
            await client.query(`CREATE DATABASE ${dbName}`);
            
            const tenantPool = new Pool({
                host: 'localhost',
                database: dbName,
                user: 'postgres',
                password: 'password'
            });
            
            await tenantPool.query(`
                CREATE TABLE IF NOT EXISTS users (
                    id SERIAL PRIMARY KEY,
                    email VARCHAR(255) UNIQUE NOT NULL,
                    password_hash VARCHAR(255) NOT NULL,
                    role VARCHAR(50) DEFAULT 'user',
                    created_at TIMESTAMP DEFAULT NOW()
                )
            `);
            
            await tenantPool.query(`
                CREATE TABLE IF NOT EXISTS settings (
                    key VARCHAR(255) PRIMARY KEY,
                    value TEXT
                )
            `);
            
            await this.masterPool.query(
                'INSERT INTO tenants (id, name, db_name, created_at) VALUES ($1, $2, $3, NOW())',
                [tenantId, config.name, dbName]
            );
            
            return { success: true, dbName };
        } catch (error) {
            return { success: false, error: error.message };
        } finally {
            client.release();
        }
    }

    async getTenantPool(tenantId) {
        const result = await this.masterPool.query(
            'SELECT db_name FROM tenants WHERE id = $1',
            [tenantId]
        );
        
        if (result.rows.length === 0) {
            throw new Error('Tenant not found');
        }
        
        return new Pool({
            host: 'localhost',
            database: result.rows[0].db_name,
            user: 'postgres',
            password: 'password'
        });
    }

    async listTenants() {
        const result = await this.masterPool.query('SELECT * FROM tenants ORDER BY created_at DESC');
        return result.rows;
    }

    async deleteTenant(tenantId) {
        const result = await this.masterPool.query('SELECT db_name FROM tenants WHERE id = $1', [tenantId]);
        
        if (result.rows.length === 0) {
            return { success: false, error: 'Tenant not found' };
        }
        
        const dbName = result.rows[0].db_name;
        
        try {
            await this.masterPool.query(`DROP DATABASE IF EXISTS ${dbName}`);
            await this.masterPool.query('DELETE FROM tenants WHERE id = $1', [tenantId]);
            return { success: true };
        } catch (error) {
            return { success: false, error: error.message };
        }
    }
}

module.exports = TenantManager;
