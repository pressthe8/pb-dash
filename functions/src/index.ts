import * as admin from 'firebase-admin';

admin.initializeApp();

export {
  beginConcept2Connection, completeConcept2Connection, getConcept2Connection, disconnectConcept2, expireGuestConnections,
} from './concept2Connection';
export { readWorkoutPage, lookupWorkouts, readLogbookFirstName } from './deviceWorkouts';
export { deleteUserAccount as deleteUserAccountFunction } from './deleteUserAccount';
export { reportBrowserEvent } from './browserEvents';
export { reportFlowEvent } from './flowEvents';
