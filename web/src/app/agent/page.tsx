import type { Metadata } from "next";
import { copy } from "@/copy";
import { AddressLink, TxLink } from "@/components/explorer-link";
import { StatusMark, type Tone } from "@/components/status-mark";
import { deployment, IDENTITY_REGISTRY } from "@/lib/aevum";
import { amount, shortHex, utc } from "@/lib/format";
import { readMandate } from "@/server/chain";

export const metadata: Metadata = { title: "Agent mandate" };
export const revalidate = 15;

const a = copy.agent;

export default async function AgentPage() {
  const agent = deployment.agent;
  const mandate = agent ? await readMandate(agent.grantId, BigInt(agent.agentId)).catch(() => null) : undefined;

  return (
    <div className="mx-auto max-w-[1200px] px-5 pb-8 pt-10 md:px-8 md:pt-16">
      <h1 className="display text-[44px] md:text-[64px]">{a.title}</h1>
      <p className="body mt-6 max-w-[600px] text-[17px] leading-relaxed">{a.intro}</p>

      {!agent && <p className="heading mt-16 max-w-[24ch] text-[28px]">{a.notDeployed}</p>}
      {mandate === null && <p className="heading mt-16 max-w-[24ch] text-[28px]">{copy.stop.unreachable}</p>}

      {agent && mandate && (
        <div className="mt-16 grid gap-14 lg:grid-cols-12 lg:gap-10">
          <section aria-labelledby="grant" className="lg:col-span-7">
            <h2 id="grant" className="heading text-[28px] md:text-[36px]">
              {a.grant}
            </h2>
            <p className="body mt-3 text-[15px]">{a.grantNote}</p>
            <Rows
              rows={[
                [a.state, <StatusMark key="s" {...grantMark(mandate.grant, mandate.chainTime)} />],
                [a.agent, <AddressLink key="a" address={mandate.grant.agent} />],
                [a.payer, <AddressLink key="p" address={mandate.grant.payer} />],
                [a.perPayment, `${amount(mandate.grant.perCallCapMicros)} tUSD8`],
                [a.total, `${amount(mandate.grant.totalCapMicros)} tUSD8`],
                [a.spent, `${amount(mandate.grant.spentMicros)} tUSD8`],
                [a.validUntil, <span key="v" className="font-mono text-[13px]">{utc(mandate.grant.validUntil)}</span>],
              ]}
            />
            <p className="muted mt-6 max-w-[560px] text-[14px] leading-relaxed">{a.revokeNote}</p>
          </section>

          <section aria-labelledby="identity" className="lg:col-span-5">
            <h2 id="identity" className="heading text-[28px] md:text-[36px]">
              {a.identity}
            </h2>
            <p className="body mt-3 text-[15px] leading-relaxed">{a.identityNote}</p>
            <Rows
              rows={[
                [a.agentId, <span key="i" className="font-mono text-[13px]">eip155:44005:{shortHex(IDENTITY_REGISTRY, 4, 4)} #{agent.agentId}</span>],
                [a.owner, <Owner key="o" value={mandate.owner} expected={mandate.grant.agent} />],
                [a.wallet, <Owner key="w" value={mandate.wallet} expected={mandate.grant.agent} />],
                [
                  a.registered,
                  <TxLink hash={agent.registerTx} />,
                ],
              ]}
            />
          </section>
        </div>
      )}

      <section aria-labelledby="limits" className="mt-24">
        <h2 id="limits" className="heading max-w-[20ch] text-[28px] md:text-[36px]">
          {a.limitsTitle}
        </h2>
        <ol className="card mt-10 px-6">
          {a.limits.map(([name, rule]) => (
            <li key={name} className="grid gap-2 border-b border-inkline last:border-b-0 py-5 md:grid-cols-12 md:gap-6">
              <span className="text-[17px] md:col-span-3">{name}</span>
              <span className="body text-[15px] leading-relaxed md:col-span-9">{rule}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function grantMark(grant: { revoked: boolean; validUntil: bigint }, chainTime: bigint): { tone: Tone; label: string } {
  if (grant.revoked) return { tone: "held", label: a.revoked };
  if (chainTime > grant.validUntil) return { tone: "neutral", label: a.expired };
  return { tone: "paid", label: a.active };
}

function Rows({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="card mt-8 px-6">
      {rows.map(([label, value]) => (
        <div key={label} className="flex flex-wrap items-baseline justify-between gap-3 border-b border-inkline last:border-b-0 py-3.5 text-[15px]">
          <dt className="muted">{label}</dt>
          <dd className="tabular">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Owner({ value, expected }: { value: string; expected: string }) {
  const matches = value.toLowerCase() === expected.toLowerCase();
  return (
    <span className="inline-flex flex-wrap items-baseline justify-end gap-3">
      <AddressLink address={value} />
      <StatusMark tone={matches ? "paid" : "held"} label={matches ? a.matches : a.differs} />
    </span>
  );
}

