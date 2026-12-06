import { Router } from 'express';
import {
  getBankProviderId,
  getBanksByCountryWithLogos,
  getMobileMoney,
  getSupportedCountries,
  isSupportedConnectCountry,
  normalizeConnectCountryCode,
  resolveMobileMoneyByPhone,
} from './directoryService.ts';
import {
  getBankConnectorAdapterProtocol,
  getConnectorAdapterProtocol,
  hasBankConnectorAdapter,
} from '../../packages/looma-pay-connect/packages/connectors/src/index.js';
import { getConnectorDiscoverySummary } from './connectorRegistry.ts';

import {
  classifyProviderTruthStatus,
  CONNECT_PRIORITY_WAVES,
  providerHealthMonitor,
} from './providerStatusModel.ts';

export const connectDirectoryRouter = Router();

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
    const code = normalizeConnectCountryCode(req.params.code);

    if (!code) {
      return res.status(400).json({ error: 'A valid two-letter country code is required.' });
    }

    if (!isSupportedConnectCountry(code)) {
      return res.status(404).json({ error: 'Country not found.' });
    }

    const clientId =
      typeof process !== 'undefined' && process.env?.BRANDFETCH_CLIENT_ID
        ? process.env.BRANDFETCH_CLIENT_ID
        : null;
    const summary = getConnectorDiscoverySummary();
    const configuredBankSet = new Set(summary.configuredBankConnectorIds);

    const banks = getBanksByCountryWithLogos(code, { clientId }).map((bank) => {
      const providerId = getBankProviderId(code, bank.slug);
      const protocol = getBankConnectorAdapterProtocol(bank);
      const truth = classifyProviderTruthStatus({
        providerId,
        protocol,
        configuredInRuntime: configuredBankSet.has(providerId),
      });
      return {
        ...bank,
        provider_id: providerId,
        connector_protocol: protocol,
        connector_available: hasBankConnectorAdapter(bank),
        ...truth,
        // Backward-compatible summary derived honestly from adapter_status (never inflates generic fallback)
        integration_status:
          truth.adapter_status === 'NATIVE_ADAPTER'
            ? 'native_adapter_built'
            : truth.adapter_status === 'REGIONAL_SWITCH_ADAPTER'
              ? 'regional_switch_adapter'
              : truth.adapter_status === 'GENERIC_FALLBACK'
                ? 'generic_fallback_only'
                : 'directory_only',
      };
    });
    return res.json({ country: code, count: banks.length, banks });
  } catch {
    return res.status(500).json({ error: 'Unable to load the country bank directory.' });
  }
});

connectDirectoryRouter.get('/countries/:code/mobile-money', (req, res) => {
  try {
    const code = normalizeConnectCountryCode(req.params.code);

    if (!code) {
      return res.status(400).json({ error: 'A valid two-letter country code is required.' });
    }

    if (!isSupportedConnectCountry(code)) {
      return res.status(404).json({ error: 'Country not found.' });
    }

    const summary = getConnectorDiscoverySummary();
    const configuredSet = new Set(summary.configuredConnectorIds);
    const directory = getMobileMoney(code);
    const providers = directory.providers.map((provider) => {
      const protocol = getConnectorAdapterProtocol(provider);
      const isInactive =
        (provider as any).active === false ||
        (provider as any).status === 'inactive' ||
        (provider as any).integration_status === 'unavailable';
      const truth = classifyProviderTruthStatus({
        providerId: provider.id,
        protocol,
        configuredInRuntime: configuredSet.has(provider.id),
        isInactive,
      });
      return {
        ...provider,
        connector_protocol: protocol,
        ...truth,
      };
    });
    return res.json({
      country: code,
      country_name: directory.country_name,
      currencies: directory.currencies,
      mobile_money_available: directory.mobile_money_available,
      research_status: directory.research_status,
      count: providers.length,
      providers,
    });
  } catch {
    return res.status(500).json({ error: 'Unable to load mobile-money providers.' });
  }
});

connectDirectoryRouter.get('/health', (_req, res) => {
  const summary = getConnectorDiscoverySummary();
  return res.json({
    executionEnabled: summary.executionEnabled,
    configuredCount:
      summary.configuredConnectorIds.length + summary.configuredBankConnectorIds.length,
    priorityWaves: CONNECT_PRIORITY_WAVES,
    providerHealth: providerHealthMonitor.getSummary(),
  });
});

connectDirectoryRouter.get('/mobile-money/resolve', (req, res) => {
  try {
    const phone = typeof req.query.phone === 'string' ? req.query.phone.trim() : '';
    const hasCountryParam = req.query.country !== undefined && String(req.query.country).trim() !== '';
    const country = hasCountryParam ? normalizeConnectCountryCode(req.query.country) : null;

    if (!phone || phone.length > 32) {
      return res.status(400).json({
        error: phone.length > 32
          ? 'Phone number exceeds maximum length.'
          : 'The phone query parameter is required.',
        code: 'INVALID_PHONE_NUMBER',
      });
    }

    if (hasCountryParam && !country) {
      return res.status(400).json({
        error: 'Country must be a valid two-letter country code.',
        code: 'INVALID_COUNTRY_CODE',
      });
    }

    const result = resolveMobileMoneyByPhone(phone, country);
    return res.json(result);
  } catch (err: any) {
    const code = err?.code;

    const status =
      code === 'COUNTRY_NOT_FOUND' ? 404 :
      code === 'INVALID_PHONE_NUMBER' || code === 'COUNTRY_PHONE_MISMATCH' || code === 'INVALID_COUNTRY_CODE'
        ? 400
        : 500;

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
    return res.json(getConnectorDiscoverySummary());
  } catch {
    return res.status(500).json({
      error: 'Unable to load connector information.',
    });
  }
});

connectDirectoryRouter.get('/bank-connectors', (req, res) => {
  try {
    const summary = getConnectorDiscoverySummary();
    const countryQuery =
      typeof req.query.country === 'string' && req.query.country.trim()
        ? normalizeConnectCountryCode(req.query.country)
        : null;
    if (req.query.country !== undefined && String(req.query.country).trim() !== '' && !countryQuery) {
      return res.status(400).json({ error: 'A valid two-letter country code is required.' });
    }
    if (countryQuery && !isSupportedConnectCountry(countryQuery)) {
      return res.status(404).json({ error: 'Country not found.' });
    }

    const protocolQuery =
      typeof req.query.protocol === 'string' && req.query.protocol.trim()
        ? req.query.protocol.trim().toLowerCase()
        : null;

    let adapters = summary.availableBankAdapters;
    if (countryQuery) {
      adapters = adapters.filter((a) => a.countryCode === countryQuery);
    }
    if (protocolQuery) {
      adapters = adapters.filter((a) => a.protocol === protocolQuery);
    }

    return res.json({
      executionEnabled: summary.configuredBankConnectorIds.length > 0,
      implementedBankConnectorIds: adapters.map((a) => a.providerId),
      configuredBankConnectorIds: summary.configuredBankConnectorIds,
      protocols: summary.bankProtocols,
      count: adapters.length,
      availableBankAdapters: adapters,
    });
  } catch {
    return res.status(500).json({
      error: 'Unable to load bank connector information.',
    });
  }
});
