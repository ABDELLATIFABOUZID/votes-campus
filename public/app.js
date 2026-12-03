import {
  createUserWithEmailAndPassword, getIdToken, onAuthStateChanged, reload,
  sendEmailVerification, signInWithEmailAndPassword, signOut,
} from 'https://www.gstatic.com/firebasejs/12.7.0/firebase-auth.js';
import { auth, castVote, configured, watchEvents, watchVote } from './firebase.js';
import { universityDomain } from './config.js';

const { createApp, ref, computed, onMounted, onUnmounted } = window.Vue;

const dateFormatter = new Intl.DateTimeFormat('fr-MA', {
  dateStyle: 'full',
  timeStyle: 'short',
  timeZone: 'Africa/Casablanca',
});

function universityEmail(email) {
  const [local, domain, extra] = (email ?? '').trim().toLowerCase().split('@');
  return Boolean(local && domain === universityDomain && extra === undefined);
}

const messages = {
  'auth/email-already-in-use': 'Cette adresse est déjà inscrite. Connecte-toi avec ton mot de passe.',
  'auth/invalid-credential': 'Adresse ou mot de passe incorrect.',
  'auth/invalid-email': 'Cette adresse e-mail est invalide.',
  'auth/weak-password': 'Choisis un mot de passe d’au moins six caractères.',
  'auth/network-request-failed': 'La connexion a échoué. Vérifie ton accès à Internet.',
  'auth/too-many-requests': 'Trop de tentatives. Réessaie dans quelques minutes.',
  'auth/operation-not-allowed': 'Active la méthode E-mail/Mot de passe dans Firebase Authentication.',
  'permission-denied': 'Accès refusé. Vérifie ton compte universitaire et les règles Firestore.',
  unavailable: 'Firestore est temporairement indisponible. Réessaie ou actualise la page.',
};

function errorMessage(error, fallback) {
  return messages[error.code] ?? fallback;
}

const EventCard = {
  template: '#event-card',
  props: {
    event: { type: Object, required: true },
    userId: { type: String, required: true },
  },
  setup(props) {
    const vote = ref(null);
    const loading = ref(true);
    const submitting = ref(false);
    const status = ref('');
    const error = ref('');
    let unsubscribe;

    onMounted(() => {
      unsubscribe = watchVote(props.event.id, props.userId, (choice) => {
        vote.value = choice;
        loading.value = false;
      }, (failure) => {
        loading.value = false;
        error.value = errorMessage(failure, 'Impossible de vérifier ton vote. Actualise la page.');
      });
    });
    onUnmounted(() => unsubscribe?.());

    const date = computed(() => {
      const value = props.event.date?.toDate?.() ?? new Date(props.event.date);
      return Number.isNaN(value.getTime()) ? 'Date à confirmer' : dateFormatter.format(value);
    });

    async function submitVote(choice) {
      if (loading.value || submitting.value || vote.value) return;
      submitting.value = true;
      error.value = '';
      try {
        const result = await castVote(props.event.id, props.userId, choice);
        vote.value = result.choice;
        status.value = result.alreadyVoted ? 'Ton vote était déjà enregistré.' : 'Vote enregistré.';
      } catch (failure) {
        error.value = errorMessage(failure, 'Le vote a échoué. Tu peux réessayer.');
      } finally {
        submitting.value = false;
      }
    }

    return { date, vote, loading, submitting, status, error, submitVote };
  },
};

createApp({
  components: { EventCard },
  setup() {
    const mode = ref('signin');
    const email = ref('');
    const password = ref('');
    const user = ref(null);
    const authLoading = ref(configured);
    const busy = ref(false);
    const notice = ref('');
    const error = ref('');
    const events = ref([]);
    const eventsLoading = ref(false);
    const eventsError = ref('');
    let stopEvents;
    let stopAuth;

    const authorized = computed(() => Boolean(user.value?.emailVerified && universityEmail(user.value.email)));

    function applySession(account) {
      stopEvents?.();
      stopEvents = undefined;
      // Les objets Firebase peuvent muter. Copie des champs lus par Vue.
      user.value = account ? { uid: account.uid, email: account.email, emailVerified: account.emailVerified } : null;
      events.value = [];
      eventsError.value = '';
      eventsLoading.value = authorized.value;
      if (authorized.value) {
        stopEvents = watchEvents((list) => {
          events.value = list;
          eventsLoading.value = false;
        }, (failure) => {
          eventsError.value = errorMessage(failure, 'Impossible de charger les événements.');
          eventsLoading.value = false;
        });
      }
    }

    onMounted(() => {
      if (!configured) return;
      stopAuth = onAuthStateChanged(auth, (account) => {
        applySession(account);
        authLoading.value = false;
      });
    });
    onUnmounted(() => {
      stopAuth?.();
      stopEvents?.();
    });

    function changeMode(nextMode) {
      mode.value = nextMode;
      error.value = '';
      notice.value = '';
      password.value = '';
    }

    async function withFeedback(operation, fallback) {
      if (busy.value) return;
      busy.value = true;
      error.value = '';
      notice.value = '';
      try {
        await operation();
      } catch (failure) {
        error.value = errorMessage(failure, fallback);
      } finally {
        busy.value = false;
      }
    }

    function authenticate() {
      if (!universityEmail(email.value)) {
        error.value = `Utilise une adresse universitaire @${universityDomain}.`;
        return;
      }
      const address = email.value.trim().toLowerCase();
      return withFeedback(async () => {
        if (mode.value === 'signup') {
          const { user: account } = await createUserWithEmailAndPassword(auth, address, password.value);
          await sendEmailVerification(account);
          notice.value = 'E-mail de vérification envoyé.';
        } else {
          await signInWithEmailAndPassword(auth, address, password.value);
        }
      }, 'L’opération a échoué. Vérifie ta connexion ou réessaie.').finally(() => {
        password.value = '';
      });
    }

    function resendVerification() {
      return withFeedback(async () => {
        await sendEmailVerification(auth.currentUser);
        notice.value = 'E-mail de vérification renvoyé.';
      }, 'Impossible d’envoyer l’e-mail de vérification. Réessaie.');
    }

    function checkVerification() {
      return withFeedback(async () => {
        const account = auth.currentUser;
        await reload(account);
        if (account.emailVerified) {
          // Rafraîchit le jeton utilisé par les règles Firestore.
          await getIdToken(account, true);
          applySession(account);
        } else {
          notice.value = 'Clique d’abord sur le lien reçu dans ta boîte mail universitaire.';
        }
      }, 'Impossible de vérifier ton adresse. Réessaie.');
    }

    function logout() {
      return withFeedback(() => signOut(auth), 'La déconnexion a échoué. Réessaie.');
    }

    return {
      configured, universityDomain, mode, email, password, user, authorized,
      authLoading, busy, notice, error, events, eventsLoading, eventsError,
      changeMode, authenticate, resendVerification, checkVerification, logout,
    };
  },
}).mount('#app');
