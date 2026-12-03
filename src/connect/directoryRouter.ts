import { Router } from 'express';

import {
  getSupportedCountries,
  getBanksByCountry,
  getMobileMoney,
  resolveMobileMoneyByPhone,
} from '../../packages/looma-pay-connect/packages/js-sdk/src/index.js';

import {
  getConnectorProtocolDefinitions,
  getImplementedConnectorIds,
  listAvailableConnectorAdapters,
} from '../../packages/looma-pay-connect/packages/connectors/src/index.js';

export const connectDirectoryRouter = Router();

function normalizeCountryCode(value: unknown): string | null {
  if (typeof value !== 'string' || !/^[a-z]{2}$/i.test(value)) {
    return null;
  }

  return value.toUpperCase();
}

function countryExists(code: string): boolean {
  return getSupportedCountries().some((country) => country.code === code);
}

connectDirectoryRouter.get('/countries', (_req, res) => {
  try {
    const countries = getSupportedCountries();
    return res.json({ count: countries.length, countries });
  } catch {
    return res.status(500).json({ error: 'Unable to load supported countries.' });
  }
});

connectDirectoryRouter.get('/countries/:code/banks', (req, res) => {
  try {
    const code = normalizeCountryCode(req.params.code);

    if (!code) {
      return res.status(400).json({ error: 'A valid two-letter country code is required.' });
    }

    if (!countryExists(code)) {
      return res.status(404).json({ error: 'Country not found.' });
    }

    const banks = getBanksByCountry(code);
    return res.json({ country: code, count: banks.length, banks });
  } catch {
    return res.status(500).json({ error: 'Unable to load the country bank directory.' });
  }
});

connectDirectoryRouter.get('/countries/:code/mobile-money', (req, res) => {
  try {
    const code = normalizeCountryCode(req.params.code);

    if (!code) {
      return res.status(400).json({ error: 'A valid two-letter country code is required.' });
    }

    if (!countryExists(code)) {
      return res.status(404).json({ error: 'Country not found.' });
    }

    const directory = getMobileMoney(code);
    return res.json({
      country: code,
      count: directory.providers.length,
      providers: directory.providers,
    });
  } catch {
    return res.status(500).json({ error: 'Unable to load mobile-money providers.' });
  }
});

connectDirectoryRouter.get('/mobile-money/resolve', (req, res) => {
  try {
    const phone = typeof req.query.phone === 'string' ? req.query.phone.trim() : '';
    const country = req.query.country === undefined
      ? null
      : normalizeCountryCode(req.query.country);

    if (!phone) {
      return res.status(400).json({ error: 'The phone query parameter is required.' });
    }

    if (req.query.country !== undefined && !country) {
      return res.status(400).json({
        error: 'Country must be a valid two-letter country code.',
      });
    }

    const result = resolveMobileMoneyByPhone(phone, country);
    return res.json(result);
  } catch (err: any) {
    const code = err?.code;

    const status =
      code === 'COUNTRY_NOT_FOUND' ? 404 :
      code === 'INVALID_PHONE_NUMBER' || code === 'COUNTRY_PHONE_MISMATCH' ? 400 :
      500;

    return res.status(status).json({
      error: status === 500
        ? 'Unable to resolve the mobile-money provider.'
        : err.message,
      code: code || 'PHONE_RESOLUTION_ERROR',
    });
  }
});

connectDirectoryRouter.get('/connectors', (_req, res) => {
  try {
    return res.json({
      implementedConnectorIds: getImplementedConnectorIds(),
      protocols: getConnectorProtocolDefinitions(),
      availableAdapters: listAvailableConnectorAdapters(),
      executionEnabled: false,
      message: 'Connector discovery only. Payment execution remains controlled by Looma Pay.',
    });
  } catch {
    return res.status(500).json({
      error: 'Unable to load connector information.',
    });
  }
});
