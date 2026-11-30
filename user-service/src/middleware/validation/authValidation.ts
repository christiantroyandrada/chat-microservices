import { body, header, ValidationChain } from 'express-validator'

// Session creation requires JSON so cross-origin browser requests require CORS preflight.
const jsonBody = header('content-type')
  .custom((_value, { req }) => req.is('application/json') === 'application/json')
  .withMessage('Content-Type must be application/json')

export const registrationValidation: ValidationChain[] = [
  jsonBody,
  // Validate username (forum-style handle). No spaces allowed; allow letters, numbers, underscores and hyphens.
  body('username')
    .trim()
    .notEmpty()
    .withMessage('Username is required')
    .isLength({ min: 3, max: 30 })
    .withMessage('Username must be between 3 and 30 characters')
    .matches(/^[A-Za-z0-9_-]+$/)
    .withMessage('Username must contain only letters, numbers, underscores (_) or hyphens (-); no spaces'),

  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email is required')
    .isEmail()
    .withMessage('Must be a valid email address')
    .normalizeEmail()
    .isLength({ max: 255 })
    .withMessage('Email must not exceed 255 characters'),

  body('password')
    .notEmpty()
    .withMessage('Password is required')
    .isLength({ min: 8, max: 128 })
    .withMessage('Password must be between 8 and 128 characters')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
    .withMessage('Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character (@$!%*?&)')
]

export const loginValidation: ValidationChain[] = [
  jsonBody,
  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email is required')
    .isEmail()
    .withMessage('Must be a valid email address')
    .normalizeEmail(),

  body('password')
    .notEmpty()
    .withMessage('Password is required')
]
