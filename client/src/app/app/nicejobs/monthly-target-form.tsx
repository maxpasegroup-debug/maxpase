"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { TextAreaField, TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { Slider, Button } from "@client/components/ui/primitives";
import { TargetProjection } from "./profile-charts";
import { ArrowRight, ChartSpline, Info, Minus, Plus, Target } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { startTransition, useActionState, useId, useState } from "react";
import { saveMonthlyEarningTargetAction, type MonthlyTargetActionState } from "@server/view-actions/ssr-function";
import styles from "./monthly-target.module.css";

const initialState: MonthlyTargetActionState = {};
const rupees = new Intl.NumberFormat("en-IN");
export function MonthlyTargetForm({ initial, mode, reason = "", minutes, targetMonth }: { targetMonth?:string; initial: number | null; mode: "ONBOARDING" | "PROFILE"; reason?: string; minutes?: number }) {
  const [state, action, pending] = useActionState(saveMonthlyEarningTargetAction, initialState);
  const [amount, setAmount] = useState(initial?.toString() ?? "50000");
  const [dailyMinutes, setDailyMinutes] = useState(minutes?.toString() ?? "");
  const [timeTouched, setTimeTouched] = useState(false);
  const timeInvalid = timeTouched && (!Number.isInteger(Number(dailyMinutes)) || Number(dailyMinutes) < 5 || Number(dailyMinutes) > 720);
  const [chartOpen, setChartOpen] = useState(false);
  const reducedMotion = useReducedMotion();
  const chartId = useId();
  const isProfile = mode === "PROFILE";
  const controlSize = isProfile ? "sm" : "md";
  const saveButton = <SubmitButton color="primary" size={controlSize} className={styles.submit} pending={pending} pendingLabel="Saving..."
    aria-label={isProfile && !pending ? "Save target" : undefined} endContent={isProfile ? undefined : <ArrowRight size={17} aria-hidden="true" />}>
    {isProfile ? <span>Save<span className={styles.saveDetail}> target</span></span> : "Review my plan"}
  </SubmitButton>;
  const cancel = <Button type="button" size="sm" variant="light" isDisabled={pending} onPress={()=>setAmount(initial?.toString()??"50000")}>Cancel</Button>;
  const formattedAmount = amount && Number.isSafeInteger(Number(amount)) && Number(amount) > 0
    ? rupees.format(Number(amount)) : undefined;
  return <Form action={action} className={`${styles.form} ${isProfile ? styles.profileForm : styles.onboardingForm} ${targetMonth && isProfile ? styles.planForm : ""}`} aria-busy={pending}
    onSubmit={isProfile ? undefined : event => {
      event.preventDefault();
      if (pending) return;
      const data = new FormData(event.currentTarget);
      startTransition(() => action(data));
    }}>
    <HiddenField name="mode" value={mode}/>{targetMonth && <HiddenField name="targetMonth" value={targetMonth}/>}
    <div className={styles.targetRow}>
      {!isProfile && <label className={styles.targetLabel} htmlFor="nicejobs-monthly-target"><Target size={20} aria-hidden="true"/>Monthly earning target</label>}
      <TextField className={styles.amountField} size={controlSize}
        startContent={<span aria-hidden="true" className={styles.currency}>₹</span>}
        endContent={formattedAmount && <span aria-hidden="true" className={styles.formattedAmount}>₹{formattedAmount}</span>}
        id="nicejobs-monthly-target" name="monthlyTarget" type="number" inputMode="numeric" min="1" max={Number.MAX_SAFE_INTEGER} step="1" isRequired
        value={amount} onChange={event => setAmount(event.target.value)} aria-label="Monthly target in rupees"
        aria-describedby={isProfile ? undefined : "target-help"} placeholder="Enter amount" />
      <div className={styles.adjust}>
        <Button type="button" size={controlSize} isIconOnly variant="flat" aria-label="Decrease target by 1,000 rupees" onPress={() => setAmount(String(Math.max(1, Number(amount) - 1000)))}><Minus size={isProfile ? 14 : 18}/></Button>
        <Slider size={controlSize} aria-label="Adjust monthly earning target" minValue={0} maxValue={Math.max(100000, Number(amount) || 0)} step={1000} value={Number(amount) || 0} onChange={value => setAmount(String(Math.max(1, Array.isArray(value) ? value[0] : value)))}/>
        <Button type="button" size={controlSize} isIconOnly variant="flat" aria-label="Increase target by 1,000 rupees" onPress={() => setAmount(String(Math.min(Number.MAX_SAFE_INTEGER, Number(amount) + 1000)))}><Plus size={isProfile ? 14 : 18}/></Button>
      </div>
      {isProfile && saveButton}{isProfile && amount!==String(initial??50000) && cancel}
      {!isProfile && <p id="target-help" className={styles.helper}>Type an amount or adjust it in ₹1,000 steps.</p>}
    </div>
    {isProfile && <div>
      <div className={styles.footer}>
        <p className={styles.disclaimer}>Earnings aren’t guaranteed.</p>
        <Button type="button" size="sm" variant="light" className={styles.chartToggle}
          aria-expanded={chartOpen} aria-controls={chartId} onPress={() => setChartOpen(open => !open)}
          startContent={<ChartSpline size={14} aria-hidden="true" />}>
          {chartOpen ? "Hide chart" : "View chart"}
        </Button>
      </div>
      <div id={chartId} aria-hidden={!chartOpen} inert={!chartOpen}>
        <AnimatePresence initial={false}>
          {chartOpen && <motion.div key="target-chart" className={styles.chartReveal}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }}>
            <div className={styles.chartPanel}><TargetProjection amount={Number(amount)} /></div>
          </motion.div>}
        </AnimatePresence>
      </div>
    </div>}
    {!isProfile && <div className={styles.planFields}>
      <div>
        <label className={styles.label} id="target-minutes-label" htmlFor="target-minutes">Daily time commitment</label>
        <div className={styles.minutesField}>
          <input id="target-minutes" name="minutes" type="number" inputMode="numeric" required min={5} max={720} step={1}
            value={dailyMinutes} onChange={event => setDailyMinutes(event.target.value)} placeholder="e.g. 45"
            onBlur={() => setTimeTouched(true)} onInvalid={() => setTimeTouched(true)}
            aria-invalid={timeInvalid || undefined} aria-describedby={timeInvalid ? "target-time-unit target-time-error" : "target-time-unit"}/>
          <span className={styles.unit} id="target-time-unit">min / day</span>
        </div>
        {timeInvalid && <p className={styles.error} id="target-time-error" role="alert">Enter a whole number from 5 to 720 minutes.</p>}
        <div className={styles.timeOptions} role="group" aria-label="Daily time shortcuts">
          {[30, 60, 120].map(value => <Button key={value} type="button" variant="bordered" size="sm"
            aria-pressed={Number(dailyMinutes) === value} onPress={() => setDailyMinutes(String(value))}>
            {value === 30 ? "30 min" : value === 60 ? "1 hour" : "2 hours"}
          </Button>)}
        </div>
      </div>
      <div>
        <label className={styles.label} id="target-reason-label" htmlFor="target-reason">What are you earning for?</label>
        <TextAreaField id="target-reason" aria-labelledby="target-reason-label" name="reason" minRows={2} isRequired maxLength={500}
          defaultValue={reason} placeholder="For example, to save for my studies"
          validate={value => value.trim() ? null : "Enter a reason for your earning goal."}/>
      </div>
    </div>}
    {state.error && <Feedback tone="danger">{state.error}</Feedback>}
    {state.message && <Feedback tone="success" toast>{state.message}</Feedback>}
    {!isProfile && <div className={styles.planFooter}>
      <p className={styles.disclaimer}><Info size={16} aria-hidden="true" /> This is a planning target. Earnings are not guaranteed.</p>
      {saveButton}
    </div>}
  </Form>;
}
