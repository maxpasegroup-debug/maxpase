import { Button } from "@client/components/ui/primitives";
import { ArrowLeft } from "lucide-react";
import styles from "../../jobs-ui/account.module.css";

export function SignupBackButton({ onBack }: { onBack: () => void }) {
  return <Button type="button" variant="light" className={styles.backButton} onPress={onBack}
    startContent={<ArrowLeft size={16} aria-hidden="true" />}>
    Back
  </Button>;
}
