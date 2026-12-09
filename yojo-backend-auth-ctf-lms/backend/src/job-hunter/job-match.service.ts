import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { AppError } from '../common/errors/app-error';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/config.schema';
import { REDIS } from '../redis/redis.module';

/**
 * Job Hunter (website Placements page, owner 14 Nov). A visitor uploads a resume; we read its text, find the
 * cybersecurity skills and experience in it, fetch matching roles and rank them. The resume is read in memory and
 * never stored or logged.
 *
 * Live roles come from the Adzuna jobs API (an official API, not scraping). Live calls are capped by
 * JOB_API_CALL_LIMIT (the test key allows 25); identical searches are cached for 24 h so they do not spend calls.
 * With no key, a used-up budget, or any API error, the Job Hunter answers with demo roles and says so.
 */

export interface JobRole {
  title: string;
  company: string;
  location: string;
  posted: string | null;
  salary: string | null;
  url: string | null;
  match: number;
  matched: string[];
}

export interface JobMatchResult {
  source: 'live' | 'demo';
  sourceNote: string;
  skills: string[];
  experienceYears: number | null;
  level: 'Fresher' | 'Junior' | 'Mid-level' | 'Senior';
  searchedFor: string;
  roles: JobRole[];
}

/** Skill dictionary: label → patterns found in resume text. */
const SKILLS: [string, RegExp][] = [
  ['SIEM', /\bsiem\b|splunk|qradar|wazuh|elastic\s*(stack|siem)|sentinel\b|arcsight/i],
  ['SOC operations', /\bsoc\b|security operations|alert triage|incident triage|l1 analyst/i],
  ['Incident response', /incident response|\bdfir\b|incident handling/i],
  ['Threat hunting', /threat hunt/i],
  ['Threat intelligence', /threat intel|\bcti\b|mitre att&?ck|ioc\b/i],
  ['Penetration testing', /penetration test|pen ?test|\bvapt\b|ethical hack|red team/i],
  ['Web app security', /owasp|burp|web app(lication)? security|\bwapt\b|sql injection|xss/i],
  ['Network security', /network security|firewall|ids\/?ips|snort|suricata|wireshark|tcp\/ip/i],
  ['Vulnerability assessment', /vulnerability (assessment|management|scan)|nessus|openvas|qualys/i],
  ['Malware analysis', /malware analysis|reverse engineer|ghidra|ida pro|yara/i],
  ['Digital forensics', /forensic|autopsy|volatility|encase|ftk\b/i],
  ['Cloud security', /cloud security|aws security|azure security|\bgcp\b|cspm|iam polic/i],
  ['GRC', /\bgrc\b|governance|risk assessment|risk management|compliance/i],
  ['ISO 27001', /iso\s*27001|isms/i],
  ['Audit', /\baudit/i],
  ['Data privacy', /privacy|gdpr|dpdp/i],
  ['PCI DSS', /pci[\s-]?dss/i],
  ['NIST', /\bnist\b/i],
  ['Linux', /\blinux\b|\bbash\b|ubuntu|kali/i],
  ['Python', /\bpython\b/i],
  ['Scripting', /powershell|scripting|\bjavascript\b/i],
  ['Networking', /\bccna\b|networking|routing|switching|subnet/i],
  ['Active Directory', /active directory|\bldap\b|kerberos/i],
  ['Nmap', /\bnmap\b/i],
  ['Metasploit', /metasploit/i],
  ['CEH', /\bceh\b|certified ethical hacker/i],
  ['Security+', /security\s*\+|security plus|comptia sec/i],
  ['OSCP', /\boscp\b/i],
  ['CISA / CISM', /\bcisa\b|\bcism\b/i],
];

/** Role families: what to search for, and which skills point to them. */
const FAMILIES: { query: string; label: string; skills: string[] }[] = [
  { query: 'soc analyst', label: 'SOC Analyst', skills: ['SIEM', 'SOC operations', 'Incident response', 'Threat hunting', 'Threat intelligence', 'Network security', 'Security+'] },
  { query: 'penetration tester', label: 'Penetration Tester', skills: ['Penetration testing', 'Web app security', 'Vulnerability assessment', 'Nmap', 'Metasploit', 'CEH', 'OSCP', 'Linux'] },
  { query: 'grc analyst', label: 'GRC Analyst', skills: ['GRC', 'ISO 27001', 'Audit', 'Data privacy', 'PCI DSS', 'NIST', 'CISA / CISM'] },
  { query: 'cloud security engineer', label: 'Cloud Security Engineer', skills: ['Cloud security', 'Linux', 'Python', 'Scripting', 'Network security'] },
  { query: 'digital forensics analyst', label: 'Forensics Analyst', skills: ['Digital forensics', 'Malware analysis', 'Incident response'] },
  { query: 'network security engineer', label: 'Network Security Engineer', skills: ['Network security', 'Networking', 'Linux', 'Active Directory'] },
];

const CALLS_KEY = 'jobs:adzuna:calls';
const CACHE = (h: string) => `jobs:adzuna:cache:${h}`;
const CACHE_SEC = 24 * 3600;

@Injectable()
export class JobMatchService {
  private readonly log = new Logger('JobMatch');
  constructor(
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /* ---------------- resume text ---------------- */
  async textOf(file: { originalname: string; mimetype: string; size: number; buffer: Buffer }): Promise<string> {
    const name = file.originalname.toLowerCase();
    const isPdf = name.endsWith('.pdf') || file.buffer.subarray(0, 5).toString('latin1') === '%PDF-';
    const isDocx = name.endsWith('.docx') || file.buffer.subarray(0, 2).toString('latin1') === 'PK';
    if (name.endsWith('.txt') && file.size < 200_000) return file.buffer.toString('utf8'); // the website's sample resume
    try {
      if (isPdf) {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { extractText, getDocumentProxy } = require('unpdf') as typeof import('unpdf');
        const pdf = await getDocumentProxy(new Uint8Array(file.buffer));
        const { text } = await extractText(pdf, { mergePages: true });
        return String(text ?? '');
      }
      if (isDocx) {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const mammoth = require('mammoth') as { extractRawText(o: { buffer: Buffer }): Promise<{ value: string }> };
        return (await mammoth.extractRawText({ buffer: file.buffer })).value;
      }
    } catch {
      throw new AppError(422, 'RESUME_UNREADABLE', 'We could not read that file. Try a PDF or DOCX exported from your editor.');
    }
    throw new AppError(415, 'RESUME_TYPE', 'Upload a PDF or DOCX resume.');
  }

  /* ---------------- profile ---------------- */
  profile(text: string) {
    const t = text.replace(/\s+/g, ' ');
    const skills = SKILLS.filter(([, re]) => re.test(t)).map(([k]) => k);
    const years = [...t.matchAll(/(\d{1,2})\+?\s*(?:years?|yrs?)(?:\s+of)?\s+(?:experience|exp)/gi)].map((m) => +m[1]);
    const experienceYears = years.length ? Math.min(30, Math.max(...years)) : null;
    const student = /\b(student|fresher|graduat|b\.?tech|bca|b\.?sc|intern)/i.test(t);
    const level: JobMatchResult['level'] =
      experienceYears == null ? (student ? 'Fresher' : 'Junior') : experienceYears < 1 ? 'Fresher' : experienceYears < 3 ? 'Junior' : experienceYears < 6 ? 'Mid-level' : 'Senior';
    const ranked = FAMILIES.map((f) => ({ f, hits: f.skills.filter((s) => skills.includes(s)).length })).sort((a, b) => b.hits - a.hits);
    const family = ranked[0].hits ? ranked[0].f : FAMILIES[0];
    return { skills, experienceYears, level, family };
  }

  private score(skills: string[], level: string, title: string, body: string) {
    const text = `${title} ${body}`;
    const matched = SKILLS.filter(([k, re]) => skills.includes(k) && re.test(text)).map(([k]) => k);
    const senior = /senior|lead|principal|manager|head/i.test(title);
    const junior = /junior|associate|trainee|intern|graduate|entry|l1\b/i.test(title);
    let s = 52 + Math.min(40, matched.length * 9);
    if ((level === 'Fresher' || level === 'Junior') && junior) s += 6;
    if ((level === 'Fresher' || level === 'Junior') && senior) s -= 14;
    if (level === 'Senior' && senior) s += 6;
    return { match: Math.max(35, Math.min(98, s)), matched: matched.slice(0, 5) };
  }

  /* ---------------- live (Adzuna) ---------------- */
  async callsLeft() {
    const used = Number((await this.redis.get(CALLS_KEY)) ?? 0);
    return Math.max(0, this.cfg.JOB_API_CALL_LIMIT - used);
  }

  private async live(query: string, level: string, skills: string[]): Promise<JobRole[] | null> {
    const { ADZUNA_APP_ID: id, ADZUNA_APP_KEY: key, ADZUNA_COUNTRY: cc } = this.cfg;
    if (!id || !key) return null;
    const what = level === 'Fresher' || level === 'Junior' ? `${query}` : query;
    const h = createHash('sha256').update(`${cc}|${what}`).digest('hex').slice(0, 24);
    let raw = await this.redis.get(CACHE(h));
    if (!raw) {
      // reserve a call from the budget first, so parallel uploads can never go over it
      const used = await this.redis.incr(CALLS_KEY);
      if (used > this.cfg.JOB_API_CALL_LIMIT) {
        await this.redis.decr(CALLS_KEY);
        return null;
      }
      const url = new URL(`https://api.adzuna.com/v1/api/jobs/${cc}/search/1`);
      url.searchParams.set('app_id', id);
      url.searchParams.set('app_key', key);
      url.searchParams.set('results_per_page', '20');
      url.searchParams.set('what', what);
      url.searchParams.set('max_days_old', '45');
      url.searchParams.set('content-type', 'application/json');
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { Accept: 'application/json' } });
        if (!res.ok) {
          this.log.warn(`Adzuna answered ${res.status}; using demo roles`);
          return null;
        }
        raw = await res.text();
        await this.redis.set(CACHE(h), raw, 'EX', CACHE_SEC);
      } catch {
        this.log.warn('Adzuna unreachable; using demo roles');
        return null;
      }
    }
    type Ad = { title?: string; description?: string; redirect_url?: string; created?: string; company?: { display_name?: string }; location?: { display_name?: string }; salary_min?: number; salary_max?: number; salary_is_predicted?: string };
    let ads: Ad[] = [];
    try {
      ads = (JSON.parse(raw) as { results?: Ad[] }).results ?? [];
    } catch {
      return null;
    }
    const strip = (s?: string) => String(s ?? '').replace(/<[^>]+>/g, '').trim();
    const inr = (n?: number) => (n ? '₹' + Math.round(n).toLocaleString('en-IN') : '');
    return ads
      .filter((a) => a.title && a.redirect_url && /^https:\/\//.test(a.redirect_url))
      .map((a) => {
        const title = strip(a.title);
        const sc = this.score(skills, level, title, strip(a.description));
        return {
          title,
          company: strip(a.company?.display_name) || 'Company not listed',
          location: strip(a.location?.display_name) || 'India',
          posted: a.created ?? null,
          salary: a.salary_min ? `${inr(a.salary_min)}${a.salary_max && a.salary_max !== a.salary_min ? ' – ' + inr(a.salary_max) : ''} a year` : null,
          url: a.redirect_url!,
          ...sc,
        };
      });
  }

  /* ---------------- demo ---------------- */
  private demo(skills: string[], level: string): JobRole[] {
    const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
    const D: [string, string, string, number, string][] = [
      ['SOC Analyst L1', 'Sample Co. (Managed security provider)', 'Hyderabad', 2, 'SIEM alert triage, Splunk, incident response, network security'],
      ['Junior Penetration Tester', 'Sample Co. (Security consultancy)', 'Bengaluru', 1, 'penetration testing, OWASP, Burp Suite, Nmap, Linux, VAPT'],
      ['Security Operations Trainee', 'Sample Co. (Bank)', 'Visakhapatnam', 4, 'SOC monitoring, SIEM, incident handling, Linux'],
      ['GRC Analyst', 'Sample Co. (Fintech)', 'Pune', 3, 'ISO 27001, risk assessment, audit, compliance, DPDP privacy'],
      ['Cloud Security Associate', 'Sample Co. (SaaS)', 'Chennai', 5, 'cloud security, AWS security, IAM policies, Python, Linux'],
      ['Threat Intelligence Analyst', 'Sample Co. (Telecom)', 'Gurugram', 6, 'threat intel, MITRE ATT&CK, IOC, SIEM'],
      ['Vulnerability Management Analyst', 'Sample Co. (Healthcare)', 'Hyderabad', 2, 'vulnerability scan, Nessus, Qualys, patching, network security'],
      ['Web Application Security Tester', 'Sample Co. (E-commerce)', 'Bengaluru', 7, 'web application security, OWASP, Burp, SQL injection, XSS'],
      ['IT Auditor (Information Security)', 'Sample Co. (Audit firm)', 'Mumbai', 8, 'audit, ISO 27001, PCI DSS, NIST, compliance'],
      ['Incident Response Analyst', 'Sample Co. (Insurance)', 'Noida', 3, 'incident response, DFIR, forensics, SIEM, threat hunting'],
      ['Network Security Engineer', 'Sample Co. (Manufacturing)', 'Chennai', 9, 'firewall, IDS/IPS, CCNA networking, Active Directory, Linux'],
      ['Digital Forensics Analyst', 'Sample Co. (Consulting)', 'Delhi', 10, 'forensics, Autopsy, Volatility, malware analysis'],
    ];
    return D.map(([title, company, location, d, body]) => ({
      title,
      company,
      location,
      posted: day(d),
      salary: null,
      url: null,
      ...this.score(skills, level, title, body),
    }));
  }

  /* ---------------- match ---------------- */
  async match(text: string): Promise<JobMatchResult> {
    if (text.replace(/\s/g, '').length < 80)
      throw new AppError(422, 'RESUME_EMPTY', 'We could not find enough text in that resume. If it is a scanned image, upload a text PDF or DOCX.');
    const p = this.profile(text);
    const live = await this.live(p.family.query, p.level, p.skills);
    const roles = (live && live.length ? live : this.demo(p.skills, p.level)).sort((a, b) => b.match - a.match).slice(0, 12);
    const isLive = !!(live && live.length);
    return {
      source: isLive ? 'live' : 'demo',
      sourceNote: isLive
        ? 'Live openings from Adzuna, matched to your resume.'
        : 'Sample roles from sample companies (demo). Live search is off or its test budget is used up.',
      skills: p.skills,
      experienceYears: p.experienceYears,
      level: p.level,
      searchedFor: p.family.label,
      roles,
    };
  }
}
