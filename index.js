'use strict';

const path = require('node:path');
const express = require('express');
const { computeAntipode } = require('./lib/antipode');
const { buildAntipodeQuery } = require('./lib/query');
const awaitSparql = require('./await-sparql').queryWikidata;

function createApp(queryWikidata = awaitSparql) {
  const app = express();
  app.disable('x-powered-by');
  app.use((request, response, next) => {
    response.setHeader('Content-Security-Policy', [
      "default-src 'none'",
      "script-src 'self'",
      "style-src 'self'",
      "img-src 'self' data: blob:",
      "font-src 'self'",
      "connect-src 'self' https://query.wikidata.org",
      "base-uri 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
    ].join('; '));
    next();
  });
  app.use(express.static(path.join(__dirname, 'public')));

  app.get('/health', (request, response) => {
    response.send({ status: 'ok' });
  });

  app.get('/get_opposite', async (request, response) => {
    try {
      const { latitude, longitude } = request.query;
      const antipode = computeAntipode(latitude, longitude);
      const sparqlQuery = buildAntipodeQuery(antipode.latitude, antipode.longitude);
      const data = await queryWikidata(sparqlQuery);
      response.send({ antipode, response: data });
    } catch (error) {
      if (error instanceof TypeError || error instanceof RangeError) {
        response.status(400).send({ error: error.message });
      } else {
        const message = error && error.message ? error.message : 'unknown upstream failure';
        response.status(502).send({ error: `Wikidata query failed: ${message}` });
      }
    }
  });

  return app;
}

module.exports = { createApp };

if (require.main === module) {
  const port = process.env.PORT || 3147;
  createApp().listen(port, () => {
    console.log(`Server started on port ${port}`);
  });
}
