// ESLint plugin "acs": each rule stops a bug this site shipped and fixed.
// The register, and how to add a rule with every bug fix: lint/BUG-RULES.md.
// eslint.config.js turns the rules on and switches each off in the one file allowed to do it.

const FUNCTION_TYPES = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);

// True when `test` holds for `node` or any node inside it, not looking inside nested functions.
function someNode(node, test) {
  if (test(node)) return true;
  if (FUNCTION_TYPES.has(node.type)) return false;
  return Object.entries(node).some(([key, value]) => {
    if (key === 'parent') return false;
    const children = Array.isArray(value) ? value : [value];
    return children.some((child) => typeof child?.type === 'string' && someNode(child, test));
  });
}

const isImportMetaEnv = (node) =>
  node.type === 'MemberExpression' && node.object.type === 'MetaProperty' && !node.computed && node.property.name === 'env';

const envFromConfig = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Read VITE_* build settings only in src/app/services/config.ts.',
      url: 'fix: 519b3dc, ecef036',
    },
    messages: {
      useConfig:
        'Import API_BASE_URL from src/app/services/config.ts instead of reading import.meta.env.{{name}} here (add an export there for a new setting, with a safe default). A VITE_ value missing at build time is undefined in production: `|| ""` sent visitors\' requests to the website host instead of the API, and an unset map key broke the church map.',
    },
    schema: [],
  },
  create(context) {
    return {
      MemberExpression(node) {
        if (!isImportMetaEnv(node.object)) return;
        const name = node.computed ? node.property.value : node.property.name;
        if (typeof name === 'string' && name.startsWith('VITE_')) {
          context.report({ node, messageId: 'useConfig', data: { name } });
        }
      },
    };
  },
};

// Position of the includeAuth argument on the shared client (src/app/services/api.ts).
const INCLUDE_AUTH_ARG = { get: 1, delete: 1, post: 2, put: 2, patch: 2 };

const publicCallsSayNoAuth = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Calls through the shared api client pass includeAuth = false, because every page on this site is public.',
      url: 'fix: 0544c5d',
    },
    messages: {
      passFalse:
        'Every page on this site is open to visitors. Call the endpoint\'s public route (for example /churches/public/:id) and pass false as includeAuth, the last argument. The client sends the sign-in token by default, and a login-only route answers a visitor with "No token provided". If only a signed-in editor can ever make this call, pass true and disable this rule on the line with the reason.',
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        if (callee.type !== 'MemberExpression' || callee.computed) return;
        if (callee.object.type !== 'Identifier' || callee.object.name !== 'api') return;
        const index = INCLUDE_AUTH_ARG[callee.property.name];
        if (index === undefined) return;
        const flag = node.arguments[index];
        if (flag?.type === 'Literal' && flag.value === false) return;
        context.report({ node, messageId: 'passFalse' });
      },
    };
  },
};

const isUseAuthCall = (node) =>
  node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'useAuth';

const noAuthGateInAppShell = {
  meta: {
    type: 'problem',
    docs: {
      description: 'The app shell renders the routes for every visitor; it never returns early on sign-in state.',
      url: 'fix: 197e6be, 643cdfd',
    },
    messages: {
      noGate:
        'Don\'t return early from the app shell on sign-in state ({{name}} from useAuth()). That showed the whole public site as Coming Soon, or a spinner, to everyone not signed in. Render the routes for every visitor, and hide only editor controls inside their own components.',
    },
    schema: [],
  },
  create(context) {
    const fromUseAuth = new Set();
    return {
      VariableDeclarator(node) {
        if (!node.init || !isUseAuthCall(node.init)) return;
        if (node.id.type === 'Identifier') fromUseAuth.add(node.id.name);
        if (node.id.type !== 'ObjectPattern') return;
        for (const property of node.id.properties) {
          if (property.type === 'Property' && property.value.type === 'Identifier') fromUseAuth.add(property.value.name);
        }
      },
      IfStatement(node) {
        let name = null;
        someNode(node.test, (child) => {
          if (isUseAuthCall(child)) name = 'useAuth()';
          else if (child.type === 'Identifier' && fromUseAuth.has(child.name)) name = child.name;
          return name !== null;
        });
        if (name && someNode(node.consequent, (child) => child.type === 'ReturnStatement')) {
          context.report({ node, messageId: 'noGate', data: { name } });
        }
      },
    };
  },
};

// The fixed start of a fetch URL: a string's value, or a template's text before its first ${...}.
function staticPrefix(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral') return node.quasis[0].value.cooked ?? '';
  return null;
}

const isFetch = (callee) =>
  (callee.type === 'Identifier' && callee.name === 'fetch') ||
  (callee.type === 'MemberExpression' &&
    !callee.computed &&
    callee.property.name === 'fetch' &&
    callee.object.type === 'Identifier' &&
    ['window', 'globalThis', 'self'].includes(callee.object.name));

const apiCallsUseBaseUrl = {
  meta: {
    type: 'problem',
    docs: {
      description: 'fetch() of an /api/ route goes to the API address, not the website host.',
      url: 'fix: claude/fix-live-bugs',
    },
    messages: {
      useBaseUrl:
        'fetch("{{url}}") asks the website\'s own host, which serves only the built pages, not the API. Call the shared client in src/app/services/api.ts, or prefix the path with API_BASE_URL from src/app/services/config.ts. The conference map posted to /api/contact/conference-interest this way; no server answered and the error was swallowed, so it never recorded anything.',
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        if (!isFetch(node.callee)) return;
        const url = staticPrefix(node.arguments[0]);
        if (url !== null && /^\/api(\/|$)/.test(url)) {
          context.report({ node, messageId: 'useBaseUrl', data: { url } });
        }
      },
    };
  },
};

const isCommaText = (node) => node?.type === "JSXText" && node.value.trim() === ",";
const isExpression = (node) => node?.type === "JSXExpressionContainer" && node.expression.type !== "JSXEmptyExpression";

const noJsxCommaJoin = {
  meta: {
    type: "problem",
    docs: {
      description: "Places are joined with joinPlace(), not `{a}, {b}` in JSX.",
      url: "fix: claude/address-comma",
    },
    messages: {
      useJoinPlace:
        "`{a}, {b}` in JSX prints a stray comma when either value is empty: the fellowship cards showed \", NSW\" for churches with no town. Use joinPlace(a, b) from src/app/utils/place.ts, which skips empty parts.",
    },
    schema: [],
  },
  create(context) {
    const check = (node) => {
      const kids = node.children;
      for (let i = 1; i < kids.length - 1; i += 1) {
        if (isCommaText(kids[i]) && isExpression(kids[i - 1]) && isExpression(kids[i + 1])) {
          context.report({ node: kids[i], messageId: "useJoinPlace" });
        }
      }
    };
    return { JSXElement: check, JSXFragment: check };
  },
};

const FIXED_STORAGES = new Set(['localStorage', 'sessionStorage']);

// `localStorage` or `sessionStorage`, bare or as `window.` / `globalThis.` / `self.`.
function fixedStorageName(node) {
  if (node.type === 'Identifier' && FIXED_STORAGES.has(node.name)) return node.name;
  if (
    node.type === 'MemberExpression' &&
    !node.computed &&
    node.object.type === 'Identifier' &&
    ['window', 'globalThis', 'self'].includes(node.object.name) &&
    FIXED_STORAGES.has(node.property.name)
  ) {
    return node.property.name;
  }
  return null;
}

// A storage key that names the sign-in token: 'acs_token', TOKEN_KEY, this.TOKEN_KEY.
function namesToken(node) {
  if (node?.type === 'Literal') return typeof node.value === 'string' && /token/i.test(node.value);
  if (node?.type === 'Identifier') return /token/i.test(node.name);
  if (node?.type === 'MemberExpression' && !node.computed) return /token/i.test(node.property.name);
  return false;
}

const tokenStorageFollowsRememberMe = {
  meta: {
    type: 'problem',
    docs: {
      description: 'The sign-in token is stored where "remember me" says, never in a fixed storage.',
      url: 'fix: fix/auth-logout',
    },
    messages: {
      followRememberMe:
        '{{storage}}.setItem() saves the sign-in token in the same place whatever "remember me" says. Unticked, the token sat in localStorage and outlived the browser session. Call AuthService.setToken(token, remember) in src/app/services/auth.ts, which keeps it in localStorage only when remember is true and in sessionStorage otherwise.',
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        if (callee.type !== 'MemberExpression' || callee.computed || callee.property.name !== 'setItem') return;
        const storage = fixedStorageName(callee.object);
        if (storage && namesToken(node.arguments[0])) {
          context.report({ node, messageId: 'followRememberMe', data: { storage } });
        }
      },
    };
  },
};

// page_content.manage alone does not let anyone change the site's pages: church
// admins hold it too, and the API answers their saves with 403.
const sitePageEditsViaAuth = {
  meta: {
    type: 'problem',
    docs: {
      description: "Who may change the site's pages is decided once, by canChangeSitePages in AuthContext.",
      url: 'fix: fix/rbac-ui-gates',
    },
    messages: {
      useCanChangeSitePages:
        "'page_content.manage' alone does not let someone change the site's pages: church admins hold it, and the API refuses their saves (403 \"Only a union or conference administrator can change site pages\"). Read canChangeSitePages from useAuth() (src/app/contexts/AuthContext.tsx), which also needs a super admin or a union or conference role.",
    },
    schema: [],
  },
  create(context) {
    const check = (node, value) => {
      if (value === 'page_content.manage') context.report({ node, messageId: 'useCanChangeSitePages' });
    };
    return {
      Literal: (node) => check(node, node.value),
      TemplateLiteral: (node) => {
        if (node.expressions.length === 0) check(node, node.quasis[0].value.cooked);
      },
    };
  },
};

// A template fixes the scheme when its text before the first ${...} starts with
// a web address, an email, a call, or a path on this site.
const FIXED_SAFE_START = /^(https?:\/\/|mailto:|tel:|[/#?])/i;

// True when an href (or an iframe's src) can only be a URL the code chose the scheme of.
function isSafeUrlValue(node) {
  switch (node.type) {
    case 'Literal':
      return true;
    case 'TemplateLiteral':
      return node.expressions.length === 0 || FIXED_SAFE_START.test(node.quasis[0].value.cooked ?? '');
    case 'Identifier':
      return node.name === 'undefined';
    case 'CallExpression':
      return node.callee.type === 'Identifier' && node.callee.name === 'safeUrl';
    case 'ConditionalExpression':
      return isSafeUrlValue(node.consequent) && isSafeUrlValue(node.alternate);
    case 'LogicalExpression':
      // A falsy left side of && ('' or null) carries no scheme.
      return (node.operator === '&&' || isSafeUrlValue(node.left)) && isSafeUrlValue(node.right);
    case 'TSAsExpression':
    case 'TSNonNullExpression':
    case 'TSSatisfiesExpression':
      return isSafeUrlValue(node.expression);
    default:
      return false;
  }
}

const linksUseSafeUrl = {
  meta: {
    type: 'problem',
    docs: {
      description: 'An href, or an iframe src, built from data goes through safeUrl().',
      url: 'fix: fix/owasp-links',
    },
    messages: {
      useSafeUrl:
        'Wrap this {{attr}} in safeUrl() from src/app/utils/safeUrl.ts. It gives the URL back only when it opens a web page, an email, a call or a path on this site, and undefined otherwise, so the page shows no link. A service website stored as "javascript:..." went straight into <a href={website}>, and a visitor\'s click ran the stored script where an editor\'s sign-in token sits (OWASP review 2026-12-14). A string, or a template whose fixed start sets the scheme (`tel:${phone}`, `https://...?q=${query}`, `/services/${id}`), needs no wrapper.',
    },
    schema: [],
  },
  create(context) {
    return {
      JSXAttribute(node) {
        if (node.name.type !== 'JSXIdentifier') return;
        const attr = node.name.name;
        const element = node.parent.name;
        const isIframeSrc = attr === 'src' && element.type === 'JSXIdentifier' && element.name === 'iframe';
        if (attr !== 'href' && !isIframeSrc) return;
        const value = node.value?.type === 'JSXExpressionContainer' ? node.value.expression : node.value;
        if (!value || value.type === 'JSXEmptyExpression' || isSafeUrlValue(value)) return;
        context.report({ node, messageId: 'useSafeUrl', data: { attr } });
      },
    };
  },
};

const rules = {
  'env-from-config': envFromConfig,
  'public-calls-say-no-auth': publicCallsSayNoAuth,
  'no-auth-gate-in-app-shell': noAuthGateInAppShell,
  'api-calls-use-base-url': apiCallsUseBaseUrl,
  'no-jsx-comma-join': noJsxCommaJoin,
  'token-storage-follows-remember-me': tokenStorageFollowsRememberMe,
  'site-page-edits-via-auth': sitePageEditsViaAuth,
  'links-use-safe-url': linksUseSafeUrl,
};

export const plugin = { meta: { name: 'eslint-plugin-acs', version: '1.0.0' }, rules };

export const ruleConfig = Object.fromEntries(Object.keys(rules).map((name) => [`acs/${name}`, 'error']));
