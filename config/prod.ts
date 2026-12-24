import type { EnvironmentConfig } from './types';

/** The public SauceDemo site the example tests run against. */
const prod: EnvironmentConfig = {
  name: 'Prod',
  baseUrl: 'https://www.saucedemo.com/',
  qaseProject: 'PR',
};

export default prod;
