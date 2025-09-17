const inquirer = require('inquirer');
const chalk = require('chalk');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

operation();

function operation() {
  inquirer
    .prompt([
      {
        type: 'list',
        name: 'action',
        message: 'O que você deseja fazer?',
        choices: [
          'Criar conta',
          'Consultar saldo',
          'Depositar',
          'Sacar',
          'Transferir',
          'Extrato',
          'Exportar CSV',
          'Configurar PIN',
          'Sair',
        ],
      },
    ])
    .then(({ action }) => {
      if (action === 'Criar conta') return createAccount();
      if (action === 'Consultar saldo') return getBalance();
      if (action === 'Depositar') return deposit();
      if (action === 'Sacar') return withdraw();
      if (action === 'Transferir') return transferFlow();
      if (action === 'Extrato') return statementFlow();
      if (action === 'Exportar CSV') return exportCSVFlow();
      if (action === 'Configurar PIN') return setPinFlow();
      if (action === 'Sair') {
        console.log(chalk.bgBlue.black('Obrigado por usar nosso banco!'));
        process.exit();
      }
      console.log(chalk.green(`Você escolheu: ${action}`));
    })
    .catch((err) => console.log(err));
}

/* ===================== Helpers ===================== */
const ACC_DIR = 'accounts';
const filePath = (name) => path.join(ACC_DIR, `${name}.json`);

function ensureDir() {
  if (!fs.existsSync(ACC_DIR)) fs.mkdirSync(ACC_DIR);
}

function parseMoney(x) {
  const v = parseFloat(String(x).replace(',', '.'));
  return Number.isFinite(v) ? v : NaN;
}

function checkAccount(accountName) {
  if (!accountName || !String(accountName).trim()) {
    console.log(chalk.bgRed.black('Nome da conta vazio.'));
    return false;
  }
  if (!fs.existsSync(filePath(accountName))) {
    console.log(chalk.bgRed.black('Esta conta não existe, escolha outro nome!'));
    return false;
  }
  return true;
}

function getAccount(accountName) {
  const json = fs.readFileSync(filePath(accountName), { encoding: 'utf8', flag: 'r' });
  return JSON.parse(json);
}

function saveAccount(accountName, data) {
  fs.writeFileSync(filePath(accountName), JSON.stringify(data, null, 2));
}

function nowISO() {
  return new Date().toISOString();
}

function logTx(accountName, type, amount, meta = {}) {
  const data = getAccount(accountName);
  data.transactions = data.transactions || [];
  data.transactions.push({
    id: Date.now(),
    at: nowISO(),
    type,            // 'DEPOSIT' | 'WITHDRAW' | 'TRANSFER_OUT' | 'TRANSFER_IN'
    amount,          // número positivo
    ...meta,         // { from, to, note, ... }
  });
  saveAccount(accountName, data);
}

function updateBalance(accountName, delta) {
  const data = getAccount(accountName);
  const saldo = Number(data.balance || 0);
  const novoSaldo = saldo + delta;

  if (novoSaldo < 0) {
    console.log(chalk.bgRed.black(`Saldo insuficiente. Saldo atual: R$ ${saldo.toFixed(2)}`));
    return { ok: false, newBalance: saldo };
  }

  data.balance = novoSaldo;
  saveAccount(accountName, data);
  return { ok: true, newBalance: novoSaldo };
}

/* ===================== PIN ===================== */
function hashPIN(pin) {
  return crypto.createHash('sha256').update(String(pin)).digest('hex');
}

function hasPin(accountName) {
  const data = getAccount(accountName);
  return Boolean(data.pinHash);
}

function verifyPinInteractive(accountName, tries = 3) {
  if (!hasPin(accountName)) return Promise.resolve(true);
  const ask = () =>
    inquirer
      .prompt([{ name: 'pin', message: `Digite o PIN de "${accountName}":`, mask: '*' }])
      .then(({ pin }) => {
        const data = getAccount(accountName);
        if (hashPIN(pin) === data.pinHash) return true;
        console.log(chalk.bgRed.black('PIN incorreto.'));
        return false;
      });

  return new Promise(async (resolve) => {
    for (let i = 0; i < tries; i++) {
      const ok = await ask();
      if (ok) return resolve(true);
    }
    console.log(chalk.bgRed.black('Muitas tentativas de PIN. Operação cancelada.'));
    resolve(false);
  });
}

/* ===================== Criar conta / PIN ===================== */
function createAccount() {
  console.log(chalk.bgGreen.black('Parabéns por escolher nosso banco!'));
  console.log(chalk.green('Defina as opções da sua conta a seguir...'));
  buildAccount();
}

function buildAccount() {
  inquirer
    .prompt([
      { name: 'accountName', message: 'Digite um nome para sua conta:' },
      {
        name: 'setPin',
        type: 'confirm',
        message: 'Deseja configurar um PIN agora?',
        default: false,
      },
      {
        name: 'pin',
        message: 'Defina um PIN (4-6 dígitos):',
        mask: '*',
        when: (ans) => ans.setPin,
        validate: (pin) => (/^\d{4,6}$/.test(pin) ? true : 'Use 4 a 6 dígitos.'),
      },
    ])
    .then(({ accountName, setPin, pin }) => {
      if (!accountName || !accountName.trim()) {
        console.log(chalk.bgRed.black('Nome inválido. Tente novamente.'));
        return buildAccount();
      }

      ensureDir();
      if (fs.existsSync(filePath(accountName))) {
        console.log(chalk.bgRed.black('Esta conta já existe, escolha outro nome!'));
        return buildAccount();
      }

      const base = { balance: 0, transactions: [] };
      if (setPin) base.pinHash = hashPIN(pin);

      saveAccount(accountName, base);
      console.log(chalk.bgGreen.black('Conta criada com sucesso! ✅'));
      operation();
    })
    .catch((err) => console.log(err));
}

function setPinFlow() {
  inquirer
    .prompt([{ name: 'accountName', message: 'Para qual conta deseja configurar o PIN?' }])
    .then(({ accountName }) => {
      if (!checkAccount(accountName)) return operation();

      return inquirer
        .prompt([
          {
            name: 'pin',
            message: 'Defina um PIN (4-6 dígitos):',
            mask: '*',
            validate: (pin) => (/^\d{4,6}$/.test(pin) ? true : 'Use 4 a 6 dígitos.'),
          },
        ])
        .then(({ pin }) => {
          const data = getAccount(accountName);
          data.pinHash = hashPIN(pin);
          saveAccount(accountName, data);
          console.log(chalk.bgGreen.black('PIN configurado com sucesso!'));
          operation();
        });
    })
    .catch((err) => console.log(err));
}

/* ===================== Consultar saldo ===================== */
function getBalance() {
  inquirer
    .prompt([{ name: 'accountName', message: 'Qual o nome da sua conta?' }])
    .then(({ accountName }) => {
      if (!checkAccount(accountName)) return operation();

      const data = getAccount(accountName);
      const saldo = Number(data.balance || 0);

      console.log(chalk.bgBlue.black(`Saldo atual de "${accountName}": R$ ${saldo.toFixed(2)}`));
      operation();
    })
    .catch((err) => console.log(err));
}

/* ===================== Depósito / Saque ===================== */
function deposit() {
  inquirer
    .prompt([
      { name: 'accountName', message: 'Qual o nome da sua conta?' },
      { name: 'amount', message: 'Quanto você deseja depositar?' },
    ])
    .then(({ accountName, amount }) => {
      if (!checkAccount(accountName)) return operation();

      const value = parseMoney(amount);
      if (!value || value <= 0) {
        console.log(chalk.bgRed.black('Valor inválido para depósito.'));
        return operation();
      }

      const { ok, newBalance } = updateBalance(accountName, value);
      if (ok) {
        logTx(accountName, 'DEPOSIT', value);
        console.log(chalk.bgGreen.black(`Depósito realizado! Saldo: R$ ${newBalance.toFixed(2)}`));
      }
      operation();
    })
    .catch((err) => console.log(err));
}

function withdraw() {
  inquirer
    .prompt([
      { name: 'accountName', message: 'Qual o nome da sua conta?' },
      { name: 'amount', message: 'Quanto você deseja sacar?' },
    ])
    .then(async ({ accountName, amount }) => {
      if (!checkAccount(accountName)) return operation();

      const pinOk = await verifyPinInteractive(accountName);
      if (!pinOk) return operation();

      const value = parseMoney(amount);
      if (!value || value <= 0) {
        console.log(chalk.bgRed.black('Valor inválido para saque.'));
        return operation();
      }

      const { ok, newBalance } = updateBalance(accountName, -value);
      if (ok) {
        logTx(accountName, 'WITHDRAW', value);
        console.log(chalk.bgGreen.black(`Saque realizado! Saldo: R$ ${newBalance.toFixed(2)}`));
      }
      operation();
    })
    .catch((err) => console.log(err));
}

/* ===================== Transferência ===================== */
function transferFlow() {
  inquirer
    .prompt([
      { name: 'from', message: 'De qual conta você quer transferir?' },
      { name: 'to', message: 'Para qual conta?' },
      { name: 'amount', message: 'Quanto deseja transferir?' },
    ])
    .then(async ({ from, to, amount }) => {
      if (!checkAccount(from) || !checkAccount(to)) return operation();
      if (from === to) {
        console.log(chalk.bgRed.black('Contas de origem e destino não podem ser iguais.'));
        return operation();
      }

      const pinOk = await verifyPinInteractive(from);
      if (!pinOk) return operation();

      const v = parseMoney(amount);
      if (!v || v <= 0) {
        console.log(chalk.bgRed.black('Valor inválido para transferência.'));
        return operation();
      }

      // Debita origem
      const deb = updateBalance(from, -v);
      if (!deb.ok) return operation();

      // Credita destino (se falhar, faz rollback)
      const cred = updateBalance(to, v);
      if (!cred.ok) {
        updateBalance(from, v); // rollback simples
        console.log(chalk.bgRed.black('Falha ao creditar destino. Operação cancelada.'));
        return operation();
      }

      logTx(from, 'TRANSFER_OUT', v, { to });
      logTx(to, 'TRANSFER_IN', v, { from });

      console.log(
        chalk.bgGreen.black(
          `Transferência realizada! Novo saldo de "${from}": R$ ${deb.newBalance.toFixed(2)}`
        )
      );
      operation();
    })
    .catch((err) => console.log(err));
}

/* ===================== Extrato / CSV ===================== */
function statementFlow() {
  inquirer
    .prompt([
      { name: 'accountName', message: 'De qual conta deseja ver o extrato?' },
      { name: 'from', message: 'Data inicial (YYYY-MM-DD) — opcional:', default: '' },
      { name: 'to', message: 'Data final (YYYY-MM-DD) — opcional:', default: '' },
    ])
    .then(({ accountName, from, to }) => {
      if (!checkAccount(accountName)) return operation();

      const data = getAccount(accountName);
      const txs = (data.transactions || []).slice().sort((a, b) => a.id - b.id);

      const fromTs = from ? Date.parse(from) : null;
      const toTs = to ? Date.parse(to) + 24 * 60 * 60 * 1000 - 1 : null; // inclui o dia final

      const filtered = txs.filter((t) => {
        const ts = Date.parse(t.at);
        if (fromTs && ts < fromTs) return false;
        if (toTs && ts > toTs) return false;
        return true;
      });

      if (!filtered.length) {
        console.log(chalk.bgBlue.black('Sem lançamentos para o período.'));
        return operation();
      }

      console.log(chalk.bgBlue.black(`Extrato de "${accountName}":`));
      filtered.forEach((t) => {
        const meta =
          t.type === 'TRANSFER_OUT' ? `→ ${t.to}` :
          t.type === 'TRANSFER_IN' ? `← ${t.from}` : '';
        console.log(
          `${t.at}  ${t.type.padEnd(13)}  R$ ${Number(t.amount).toFixed(2)} ${meta}`
        );
      });

      const saldo = Number(data.balance || 0);
      console.log(chalk.bgBlue.black(`Saldo atual: R$ ${saldo.toFixed(2)}`));
      operation();
    })
    .catch((err) => console.log(err));
}

function exportCSVFlow() {
  inquirer
    .prompt([{ name: 'accountName', message: 'De qual conta deseja exportar o CSV?' }])
    .then(({ accountName }) => {
      if (!checkAccount(accountName)) return operation();

      const data = getAccount(accountName);
      const txs = data.transactions || [];

      const header = 'id,at,type,amount,meta\n';
      const rows = txs.map((t) => {
        const meta = { ...t };
        delete meta.id;
        delete meta.at;
        delete meta.type;
        delete meta.amount;
        return `${t.id},${t.at},${t.type},${t.amount},"${JSON.stringify(meta).replaceAll('"','""')}"`;
      });

      const out = header + rows.join('\n');
      const outPath = path.join(ACC_DIR, `${accountName}-extrato.csv`);
      fs.writeFileSync(outPath, out);
      console.log(chalk.bgGreen.black(`CSV exportado em: ${outPath}`));
      operation();
    })
    .catch((err) => console.log(err));
}
