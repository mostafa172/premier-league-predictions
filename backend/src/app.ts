/* filepath: backend/src/app.ts */
import { audit, auditRequest } from './middleware/audit.middleware';
import { authenticateToken } from './middleware/auth.middleware';
import { browserActivity } from './controllers/audit.controller';
import { recordAudit } from './services/audit';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { connectDatabase } from './config/sequelize';
import { startFootballSync } from './jobs/football-sync.scheduler';

import authRoutes from './routes/auth.routes';
import predictionsRoutes from './routes/predictions.routes';
import fixturesRoutes from './routes/fixtures.routes';
import adminRoutes from './routes/admin.routes';
import teamsRoutes from './routes/teams.routes';
import leaguesRoutes from './routes/leagues.routes';

// Preserve Node's default fatal exit behavior. A dying process cannot rely on Postgres.
process.on('uncaughtExceptionMonitor', (_error, origin) => {
    console.error(JSON.stringify({ action: 'system.crash', origin, at: new Date() }));
});

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(helmet());
app.use(cors({ exposedHeaders: ['X-Request-Id'] }));
app.use('/api', auditRequest);
app.use(morgan(':method :status :response-time ms :res[x-request-id]'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routes
app.post('/api/activity', audit('activity.submit'), authenticateToken, browserActivity);
app.use('/api/auth', authRoutes);
app.use('/api/predictions', predictionsRoutes);
app.use('/api/fixtures', fixturesRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/teams', teamsRoutes);
app.use('/api/leagues', leaguesRoutes);

// Health check
app.get('/api/health', audit('health'), (req, res) => {
    res.json({ 
        status: 'OK', 
        message: 'Premier League Predictions API is running with Sequelize!',
        timestamp: new Date().toISOString() 
    });
});

// Initialize database and start server
const startServer = async () => {
    try {
        // Connect to database (this will set up associations automatically)
        await connectDatabase();

        startFootballSync();

        app.listen(PORT, () => {
            void recordAudit({ source: 'system', action: 'system.start', outcome: 'success' });
            console.log(`🚀 Server running on port ${PORT}`);
            console.log(`🏥 Health check: http://localhost:${PORT}/api/health`);
            console.log(`📊 Environment: ${process.env.NODE_ENV || 'development'}`);
        });
    } catch (error) {
        console.error('❌ Failed to start server:', error);
        process.exit(1);
    }
};

startServer();