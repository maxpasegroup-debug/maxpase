import { Anchor } from "@client/components/ui/navigation";
import { ArrowUpRight, Mail, MapPin, Phone } from "lucide-react";
import { jobsContact } from "./landing-data";
import styles from "./contact.module.css";

const officeAddress = "2619, T2, 6th Floor, HiLITE Business Park, HiLITE City, near Guruvayurappan College, Kozhikode, Kozhikode – 673014, Kerala, India";
const mapDestination = encodeURIComponent("HiLITE Business Park - Tower 2, HiLITE City, Kozhikode, Kerala, India");

export function ContactSection() {
  return <section className={styles.section} id="contact" aria-labelledby="contact-title">
    <div className={styles.details}>
      <h2 id="contact-title">Contact us</h2>
      <address className={styles.address}>
        <Anchor href={jobsContact.phone.href} className={styles.row}>
          <Phone size={20} aria-hidden="true"/>
          <span><small>Phone</small>{jobsContact.phone.label}</span>
        </Anchor>
        <Anchor href={`mailto:${jobsContact.email}`} className={styles.row}>
          <Mail size={20} aria-hidden="true"/>
          <span><small>Email</small>{jobsContact.email}</span>
        </Anchor>
        <div className={styles.row}>
          <MapPin size={20} aria-hidden="true"/>
          <span><small>Office address</small>{officeAddress}</span>
        </div>
      </address>
    </div>
    <div className={styles.mapCard}>
      <iframe title="Google map showing HiLITE Business Park, Tower 2, in Kozhikode"
        src={`https://maps.google.com/maps?q=${mapDestination}&z=16&output=embed`}
        loading="lazy" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      <div className={styles.mapFooter}>
        <strong>HiLITE Business Park · Tower 2</strong>
        <Anchor href={`https://www.google.com/maps/dir/?api=1&destination=${mapDestination}`} target="_blank" rel="noopener noreferrer">
          Get directions <ArrowUpRight size={16} aria-hidden="true"/>
        </Anchor>
      </div>
    </div>
  </section>;
}
