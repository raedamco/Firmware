const { onDocumentUpdated, onDocumentWritten } = require('firebase-functions/v2/firestore');
const logger = require('firebase-functions/logger');
const { batteryChanges, occupancyChange } = require('./events');

const structure = 'Companies/{companyName}/Data/{structure}';

exports.batteryLevelNotify = onDocumentUpdated(structure, (event) => {
  const changes = batteryChanges(event.data?.before.data(), event.data?.after.data());
  for (const { unit, level } of changes) {
    const metadata = { ...event.params, unit, level };
    if (level < 20) logger.warn('Low sensor battery', metadata);
    else logger.info('Battery level changed', metadata);
  }
});

// A state change generally creates an interval. A repeated reading extends
// it. Listen to both cases and suppress time-only updates and removals.
exports.occupancyChangeNotify = onDocumentWritten(
  structure + '/{floor}/{spotId}/Data/{dataId}',
  (event) => {
    const before = event.data?.before?.data();
    const after = event.data?.after?.data();
    if (after?.Occupied === null && before?.Occupied !== null) {
      logger.warn('Stall state unknown', event.params);
      return;
    }
    const result = occupancyChange(before, after);
    if (result !== null) logger.info('Stall observation', { ...event.params, occupied: result });
  },
);
