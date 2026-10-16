import util from 'util';

// Recent console output kept in memory for the /logs page (pm2 log files have no timestamps and need SSH).
// Lost on restart; pm2 logs on the server remain the full history.
const MAX_LINES = 2000;

export interface LogLine {
  time:  string;
  level: 'info' | 'warn' | 'error';
  msg:   string;
}

const lines: LogLine[] = [];

function capture(level: LogLine['level'], original: (...args: any[]) => void) {
  return (...args: any[]) => {
    lines.push({ time: new Date().toISOString(), level, msg: util.format(...args) });
    if (lines.length > MAX_LINES) lines.splice(0, lines.length - MAX_LINES);
    original(...args);
  };
}

console.log   = capture('info', console.log.bind(console));
console.warn  = capture('warn', console.warn.bind(console));
console.error = capture('error', console.error.bind(console));

export function getLogs(limit = 500): LogLine[] {
  return lines.slice(-limit);
}
