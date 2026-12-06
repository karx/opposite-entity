'use strict';

const express = require('express');
const { computeAntipode } = require('./lib/antipode');
const { buildAntipodeQuery } = require('./lib/query');
const awaitSparql = require('./await-sparql');

function createApp(queryWikidata = awaitSparql) {
  const app = express();
  app.disable('x-powered-by');

  app.get('/get_opposite', async (request, response) => {
    const { latitude, longitude } = request.query;
    const antipode = computeAntipode(latitude, longitude);
    const sparqlQuery = buildAntipodeQuery(antipode.latitude, antipode.longitude);
    const data = await queryWikidata(sparqlQuery);
    response.send({ response: data });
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
