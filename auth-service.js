const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

class AuthService {
    constructor(tenantPool) {
        this.pool = tenantPool;
        this.jwtSecret = process.env.JWT_SECRET || 'secret-key';
    }

    async register(email, password, role = 'user') {
        const passwordHash = await bcrypt.hash(password, 10);
        
        const result = await this.pool.query(
            'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id, email, role',
            [email, passwordHash, role]
        );
        
        return result.rows[0];
    }

    async login(email, password) {
        const result = await this.pool.query(
            'SELECT * FROM users WHERE email = $1',
            [email]
        );
        
        if (result.rows.length === 0) {
            throw new Error('User not found');
        }
        
        const user = result.rows[0];
        const valid = await bcrypt.compare(password, user.password_hash);
        
        if (!valid) {
            throw new Error('Invalid password');
        }
        
        const token = jwt.sign(
            { userId: user.id, email: user.email, role: user.role },
            this.jwtSecret,
            { expiresIn: '24h' }
        );
        
        return { token, user: { id: user.id, email: user.email, role: user.role } };
    }

    verifyToken(token) {
        return jwt.verify(token, this.jwtSecret);
    }

    async hasRole(userId, requiredRole) {
        const result = await this.pool.query(
            'SELECT role FROM users WHERE id = $1',
            [userId]
        );
        
        if (result.rows.length === 0) {
            return false;
        }
        
        const userRole = result.rows[0].role;
        const roles = { admin: 3, manager: 2, user: 1 };
        
        return (roles[userRole] || 0) >= (roles[requiredRole] || 0);
    }
}

module.exports = AuthService;
