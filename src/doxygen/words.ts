/**
 * The few words that end up inside the model because they are part of a title, not of the interface. They follow
 * OUTPUT_LANGUAGE, like the titles that Doxygen writes itself.
 */
const ENGLISH = {
  anonymous: 'anonymous',
  author: 'Author',
  authors: 'Authors',
  version: 'Version',
  date: 'Date',
  copyright: 'Copyright',
  requirements: 'Requirements',
  satisfies: 'Satisfies',
  verifies: 'Verifies',
  satisfiedby: 'Satisfied by',
  verifiedby: 'Verified by',
};

export type Words = typeof ENGLISH;

const SPANISH: Words = {
  anonymous: 'anónimo',
  author: 'Autor',
  authors: 'Autores',
  version: 'Versión',
  date: 'Fecha',
  copyright: 'Copyright',
  requirements: 'Requisitos',
  satisfies: 'Cumple',
  verifies: 'Verifica',
  satisfiedby: 'Lo cumple',
  verifiedby: 'Lo verifica',
};

export const wordsFor = (lang: string): Words => (lang.startsWith('es') ? SPANISH : ENGLISH);
