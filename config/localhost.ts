import type { EnvironmentConfig } from './types';

/** A locally served app, with the mail catcher from docker-compose.mail.yml. */
const localhost: EnvironmentConfig = {
  name: 'localhost',
  baseUrl: 'http://localhost:3000/',
  mailProvider: 'mailpit',
  mailApiUrl: 'http://localhost:8025',
};

export default localhost;
