/** @param {import('./native-document').NativeBlock} block */
export function nativeCodeText(block) {
  return (block.paragraph?.elements || []).map(element => element.textRun?.content || '').join('');
}

/** @param {import('./native-document').NativeBlock} block */
function eligible(block) {
  const paragraph = block?.paragraph;
  return !!paragraph && !paragraph.bullet
    && !/^HEADING_/.test(paragraph.paragraphStyle?.namedStyleType || '')
    && !(paragraph.elements || []).some(element => !element.textRun);
}

/** @param {import('./native-document').NativeBlock} block */
function isMonoParagraph(block) {
  if (!eligible(block)) return false;
  const runs = block.paragraph.elements.filter(element => element.textRun?.content.trim()).map(element => element.textRun);
  return runs.length > 0 && runs.every(run => /mono|courier|consolas/i.test(run.textStyle?.weightedFontFamily?.fontFamily || ''));
}

/** @param {import('./native-document').NativeBlock} block */
function isBoldParagraph(block) {
  const runs = (block?.paragraph?.elements || []).filter(element => element.textRun?.content.trim()).map(element => element.textRun);
  return runs.length > 0 && runs.every(run => run.textStyle?.bold);
}

/** Word code fonts are useful evidence, but bold monospace also occurs in prose.
 * @param {import('./native-document').NativeBlock} block
 */
export function isNativeCode(block) {
  if (!eligible(block)) return false;
  const text = nativeCodeText(block).trim();
  if (!text) return false;
  if (isMonoParagraph(block) && !isBoldParagraph(block)) return true;

  // The original also contains complete examples in its normal paragraph font.
  return /^(?:\/\/|\/\*|\*\/|\*(?:\s|$))/.test(text)
    || /^[{}()[\];,]+(?:\s*\/\/.*)?$/.test(text)
    || /^}\s*,[^]*\);$/.test(text)
    || /^@[\w.]+(?:\([^]*\))?$/.test(text)
    || /^(?:(?:public|protected|private|static|final|abstract|sealed)\s+)*(?:class|interface|enum|record|import|package)\s+[\w$.]/.test(text)
    || /^(?:}\s*)?(?:(?:else\s+)?(?:if|for|while|switch|catch|synchronized)\s*\(|(?:else|try|finally|do)\s*(?:\{|$))/.test(text)
    || /^(?:return|throw)\s+[^]*;/.test(text)
    || /^(?:break|continue);?$/.test(text)
    || /^(?:new\s+)?[\w$.]+(?:<[^>]+>)?\([^]*(?:[);{]|\/\/[^]*)$/.test(text)
    || /^(?:new\s+)?[\w$.]+(?:<[^>]+>)?\($/.test(text)
    || /^\.[A-Za-z_$][\w$]*\(/.test(text)
    || /^(?:(?:public|protected|private|static|final|volatile|synchronized|native|abstract)\s+)*[\w$]+(?:<[^>]+>)?(?:\[\])*\s+[\w$]+\s*(?:=|;|\([^]*(?:\{|;)$)/.test(text)
    || /^[\w$.\[\]]+\s*(?:\+\+|--|[+*/%-]?=)[^]*;/.test(text)
    || /^(?:acquire|work)$/.test(text);
}

const SQL_START = /^(?:SELECT\b(?:\s|$)|INSERT\s+INTO\b|UPDATE\s+[a-zA-Z_`]|DELETE\s+(?:FROM|[a-zA-Z_`]\w*\s+FROM)\b|CREATE\s+(?:OR\s+REPLACE\s+)?(?:TEMPORARY\s+)?(?:DATABASE|SCHEMA|TABLE|VIEW|UNIQUE\s+INDEX|INDEX|PROCEDURE|FUNCTION|TRIGGER)\b|ALTER\s+(?:TABLE|DATABASE|VIEW)\b|DROP\s+(?:TEMPORARY\s+)?(?:DATABASE|SCHEMA|TABLE|VIEW|INDEX|PROCEDURE|FUNCTION|TRIGGER)\b|TRUNCATE\s+TABLE\b|WITH\s+(?:RECURSIVE\s+)?[a-zA-Z_`][\w$]*\s+(?:AS\b|\()|EXPLAIN\s+(?:ANALYZE\s+)?(?:SELECT|WITH|INSERT|UPDATE|DELETE)\b|SHOW\s+(?:DATABASES|TABLES|COLUMNS|INDEX|CREATE|VARIABLES|STATUS)\b|DESCRIBE\s+[a-zA-Z_`]|USE\s+[a-zA-Z_`]|CALL\s+[a-zA-Z_`]|DELIMITER\s+\S+)/i;
const SQL_CLAUSE = /^(?:FROM|WHERE|(?:LEFT|RIGHT|INNER|OUTER|FULL(?:\s+OUTER)?|CROSS|NATURAL)\s+JOIN|JOIN|STRAIGHT_JOIN|ON|USING|GROUP\s+BY|HAVING|ORDER\s+BY|LIMIT|OFFSET|UNION(?:\s+ALL)?|INTERSECT|EXCEPT|VALUES|SET|INTO|AS\b|ADD\b|DROP\b|MODIFY\b|CHANGE\b|RENAME\b|ALTER\b|RETURNING|BEGIN|END(?:\s+(?:IF|LOOP|WHILE|CASE))?|DECLARE|IF|ELSEIF|LOOP|WHILE|REPEAT|UNTIL|CASE|WHEN|THEN|ELSE|WINDOW|PARTITION\s+BY|ROWS\b|RANGE\b|OVER\b|AND\b|OR\b|NOT\b|PRIMARY\s+KEY|FOREIGN\s+KEY|REFERENCES|CONSTRAINT|UNIQUE|CHECK|INDEX|KEY|ENGINE\b|DEFAULT\b|LEAVE|ITERATE)/i;

function isSqlProse(text) {
  if (/\.\.\.$/.test(text)) return false;
  if (/^[A-Z][^;{}]*[.!?]$/.test(text)) {
    if (SQL_START.test(text) && /[;(*=`]/.test(text)) return false;
    return true;
  }
  return /^(?:Note|Output|Result|Explanation|Example|Scenario|Query|Summary)\s*(?:\d+\s*)?[:\-–]/i.test(text);
}

function isSqlStarter(block) {
  if (!eligible(block)) return false;
  const text = nativeCodeText(block).trim();
  if (!text || isSqlProse(text)) return false;
  if (isMonoParagraph(block) && !isBoldParagraph(block)) return true;
  if (/^--\s+\S/.test(text)) return true;
  if (!SQL_START.test(text)) return false;
  // Avoid matching English prose sentences that begin with "Update the...", "Create a...", "With this...", etc.
  if (/^(?:Select|Update|Delete|Create|Drop|With|Use|Show|Describe|Alter|Insert|Explain)\s+(?:the|a|an|this|that|your|each|every|all\s+the|how|why|when|what)\b/.test(text)) return false;
  return !isBoldParagraph(block) || /[;(*=`]/.test(text);
}

function isSqlContinuation(block, openStatement) {
  if (!eligible(block)) return false;
  const raw = nativeCodeText(block);
  const text = raw.trim();
  if (!text || isSqlProse(text)) return false;
  if (isSqlStarter(block)) return true;
  if (!openStatement) return false;
  if (SQL_CLAUSE.test(text) || /^--/.test(text) || /^[(),;]+$/.test(text) || /^[()]/.test(text)) return true;
  if (/[.!?]$/.test(text) && !/\.\.\.$/.test(text) && !/^[a-zA-Z_`'][^!?]*;\s*$/.test(text)) return false;
  if (/^\s{2,}\S/.test(raw) || /^[a-zA-Z_`*][\w$.*`]*$/.test(text)) return true;
  if (/^[a-zA-Z_`*][\w$.*`]*\s+AS\s+[a-zA-Z_`][\w$]*,?\s*(?:--.*)?$/i.test(text)) return true;
  if (/^[a-zA-Z_`][\w$.*(),\s'"`+\-/%!=<>]*$/.test(text) && /[(),;*='`<>+\-%]/.test(text)) return true;
  if (/^[a-zA-Z_`][\w$]*(\.[a-zA-Z_`*][\w$*]*)?(?:\s+(?:AS\s+)?[a-zA-Z_`][\w$]*)?(?:\s*(?:INT|BIGINT|SMALLINT|TINYINT|VARCHAR|CHAR|TEXT|DECIMAL|NUMERIC|DATE|DATETIME|TIMESTAMP|BOOLEAN|FLOAT|DOUBLE|JSON|NOT\s+NULL|NULL|PRIMARY\s+KEY|AUTO_INCREMENT|UNIQUE|DEFAULT|REFERENCES|ASC|DESC|OVER|FILTER|WITHIN)\b|\s*\()/i.test(text)) return true;
  return false;
}

/** Group only consecutive code, retaining blank lines between source paragraphs.
 * @param {import('./native-document').NativeBlock[]} content
 * @param {number} start
 * @param {{strict?: boolean, sql?: boolean}} [options]
 */
export function nativeCodeGroup(content, start, { strict = false, sql = false } = {}) {
  const first = content[start];
  if (sql) {
    if (!isSqlStarter(first)) return null;
    let end = start + 1;
    let cursor = end;
    let openStatement = !nativeCodeText(first).trim().endsWith(';');
    while (cursor < content.length) {
      const block = content[cursor];
      const text = nativeCodeText(block).trim();
      if (isSqlContinuation(block, openStatement)) {
        openStatement = !text.endsWith(';');
        end = ++cursor;
      } else if (eligible(block) && !text) {
        cursor++;
      } else break;
    }
    const slice = content.slice(start, end);
    const nonEmpty = slice.filter(block => nativeCodeText(block).trim());
    const joined = nonEmpty.map(block => nativeCodeText(block).trim()).join('\n');
    if (nonEmpty.length === 1 && !nonEmpty.some(isMonoParagraph) && !joined.endsWith(';') && !/\b(?:FROM|INTO|TABLE|VALUES|SET)\b/i.test(joined)) return null;
    return { end, code: slice.map(nativeCodeText).join('') };
  }
  if (!isNativeCode(first)) return null;
  const isStrictProse = block => strict && !isMonoParagraph(block) && (isBoldParagraph(block) || /^[^"'/]*;\s+[a-z]{2,}\s+[a-z]{2,}/.test(nativeCodeText(block).trim()));
  if (isStrictProse(first)) return null;
  let end = start + 1;
  let cursor = end;
  let parameters = nativeCodeText(first).trim().endsWith('(');
  while (cursor < content.length) {
    const block = content[cursor];
    const text = nativeCodeText(block).trim();
    const parameter = parameters && eligible(block)
      && /^(?:final\s+)?[A-Za-z_$][\w$]*(?:<[^>]+>)?(?:\[\])*\s+[a-z_$][\w$]*,?$/.test(text);
    const monoContinuation = strict && isMonoParagraph(block) && !!text;
    const codeMatch = (isNativeCode(block) && !isStrictProse(block)) || monoContinuation;
    if (codeMatch || parameter) {
      parameters = text.endsWith('(') || (parameter && text.endsWith(','));
      end = ++cursor;
    } else if (eligible(block) && (!text || /^(?:…|\.(?:\s*\.){2,})$/.test(text))) {
      cursor++;
    } else break;
  }
  const slice = content.slice(start, end);
  if (strict) {
    const nonEmpty = slice.filter(block => nativeCodeText(block).trim());
    if (!nonEmpty.some(isMonoParagraph) && nonEmpty.length < 2) return null;
  }
  return { end, code: slice.map(nativeCodeText).join('') };
}
