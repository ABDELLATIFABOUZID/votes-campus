import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.7.0/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/12.7.0/firebase-auth.js';
import {
  collection, doc, getFirestore, onSnapshot, orderBy, query, runTransaction, serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/12.7.0/firebase-firestore.js';
import { firebaseConfig } from './config.js';

export const configured = ['apiKey', 'authDomain', 'projectId', 'appId']
  .every((key) => Boolean(firebaseConfig[key]?.trim()));
const app = configured ? initializeApp(firebaseConfig) : null;
export const auth = app ? getAuth(app) : null;
const db = app ? getFirestore(app) : null;
if (auth) auth.languageCode = 'fr';

export function watchEvents(onEvents, onError) {
  const events = query(collection(db, 'events'), orderBy('date'));
  return onSnapshot(events, (snapshot) => {
    onEvents(snapshot.docs.map((event) => ({ ...event.data(), id: event.id })));
  }, onError);
}

function voteReference(eventId, userId) {
  return doc(db, 'events', eventId, 'votes', userId);
}

export function watchVote(eventId, userId, onVote, onError) {
  return onSnapshot(voteReference(eventId, userId), (snapshot) => {
    onVote(snapshot.data()?.vote ?? null);
  }, onError);
}

export async function castVote(eventId, userId, choice) {
  if (choice !== 'yes' && choice !== 'no') {
    throw new Error('Choix de vote invalide.');
  }

  const eventRef = doc(db, 'events', eventId);
  const voteRef = voteReference(eventId, userId);
  return runTransaction(db, async (transaction) => {
    const vote = await transaction.get(voteRef);
    if (vote.exists()) {
      return { choice: vote.data().vote, alreadyVoted: true };
    }

    const event = await transaction.get(eventRef);
    if (!event.exists()) {
      throw new Error('Événement introuvable.');
    }

    const counter = choice === 'yes' ? 'yesVotes' : 'noVotes';
    transaction.set(voteRef, { vote: choice, createdAt: serverTimestamp() });
    transaction.update(eventRef, { [counter]: event.data()[counter] + 1 });
    return { choice, alreadyVoted: false };
  });
}
