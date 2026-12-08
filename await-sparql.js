'use strict';

const WDQS_ENDPOINT = 'https://query.wikidata.org/sparql';
const USER_AGENT = 'opposite-entity/2.0 (https://github.com/karx/opposite-entity; node)';
const TIMEOUT_MS = 10000;

class SPARQLQueryDispatcher {
  constructor({ endpointUrl = WDQS_ENDPOINT, fetchImpl = fetch, userAgent = USER_AGENT, timeoutMs = TIMEOUT_MS } = {}) {
    this.endpointUrl = endpointUrl;
    this.fetchImpl = fetchImpl;
    this.userAgent = userAgent;
    this.timeoutMs = timeoutMs;
  }

  async query(sparqlQuery) {
    const fullUrl = `${this.endpointUrl}?query=${encodeURIComponent(sparqlQuery)}`;
    const headers = {
      Accept: 'application/sparql-results+json',
      'User-Agent': this.userAgent,
    };
    const response = await this.fetchImpl(fullUrl, {
      headers,
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) {
      throw new Error(`WDQS HTTP ${response.status}`);
    }
    return response.json();
  }
}

const queryDispatcher = new SPARQLQueryDispatcher();

async function queryWikidata(sparqlQuery) {
  return queryDispatcher.query(sparqlQuery);
}

module.exports = { SPARQLQueryDispatcher, queryWikidata };
