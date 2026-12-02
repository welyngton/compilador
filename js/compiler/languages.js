// Registro das linguagens disponíveis no simulador
import { C, Java, JavaScript } from './lang-cfamily.js';
import { Python } from './lang-python.js';
import { Pascal } from './lang-pascal.js';
import { makeCustomLanguage, DEFAULT_CUSTOM } from './lang-custom.js';

export const LANGS = { js: JavaScript, python: Python, java: Java, pascal: Pascal, c: C };
export { makeCustomLanguage, DEFAULT_CUSTOM };
