require('dotenv').config();

const express = require('express');
const app = express();
const http = require('http');
const server = http.createServer(app);
const logger = require('morgan');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const passport = require('passport');
const multer = require('multer');
require('./config/passport')(passport);

// Importar las rutas centralizadas
const initializeRoutes = require('./routes');

const PORT = process.env.PORT;
const HOST = process.env.HOST;

// Detrás de Nginx: IP real del cliente (rate limit) y protocolo (https) desde X-Forwarded-*
app.set('trust proxy', 1);

app.use(helmet());

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 10,
    message: { success: false, message: 'Demasiados intentos. Intenta nuevamente en 15 minutos.' },
    standardHeaders: true,
    legacyHeaders: false,
});
app.use('/api/users/login', loginLimiter);

/**
* MIDDLEWARE IDENTIFY TENANT
*/
const {getTenantDatabaseConnection} = require('./middleware/tenantDbMiddleware');
app.use(getTenantDatabaseConnection);

/**
* Importar y usar el Middleware de CORS
*/
const corsMiddleware = require('./middleware/corsMiddleware');
app.use(corsMiddleware);

app.use(logger('dev'));
app.use(express.json());
app.use(express.urlencoded({
    extended: true
}));

// Autenticación stateless por JWT (sin express-session)
app.use(passport.initialize());

app.disable('x-powered-by');
app.set('port', PORT);

const upload = multer({
    storage: multer.memoryStorage()
})

/*
* Inicializar las rutas
*/
initializeRoutes(app, upload);

app.get('/', (request, response) => {
    response.send('Ruta raiz del backend');
});

// Middleware global de manejo de errores
app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(err.status || 500).json({
        success: false,
        message: err.message || 'Error interno del servidor'
    });
});

/**
* INIT SERVER
*/
server.listen(PORT, HOST || 'localhost', function(){
    console.log('/////////////////////////////////////////////////////////////////////');
    console.log('//SERVIDOR ORDER NOW EN LINEA en '+ HOST + ':'+ PORT + ' Iniciada...//');
    console.log('/////////////////////////////////////////////////////////////////////');
});