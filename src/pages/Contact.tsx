import { useState } from "react";
import { Helmet } from "react-helmet-async";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useLanguage } from "@/contexts/LanguageContext";
import { useToast } from "@/hooks/use-toast";
import { Mail, Phone, Loader2, MessageCircle } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

const contactSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  email: z.string().trim().email("Enter a valid email"),
  subject: z.string().trim().min(1, "Subject is required").max(200),
  message: z.string().trim().min(1, "Message is required").max(2000),
});

const numbers = [
  { display: "+234 816 331 0471", link: "2348163310471" },
  { display: "+234 816 818 4730", link: "2348168184730" },
];
const EMAIL = "Tahleemacademy09@gmail.com";
const waText = encodeURIComponent("As-salamu alaykum wa rahmatullahi wa barakatuh. I would like to make an enquiry about Tahleem Academy.");

const Contact = () => {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [form, setForm] = useState({ name: "", email: "", subject: "", message: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = contactSchema.safeParse(form);
    if (!result.success) {
      const fieldErrors: Record<string, string> = {};
      result.error.errors.forEach((err) => { if (err.path[0]) fieldErrors[err.path[0] as string] = err.message; });
      setErrors(fieldErrors);
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      const { error } = await (supabase as any).from("contact_messages").insert({
        name: result.data.name, email: result.data.email, subject: result.data.subject,
        message: result.data.message, created_at: new Date().toISOString(),
      });
      if (error) throw error;
      toast({ title: t("Message received, jazakum Allahu khayran", "وصلتنا رسالتك، جزاك الله خيرًا"),
        description: t("Our team will review your enquiry and get back to you.", "سيراجع فريقنا رسالتك ويتواصل معك بإذن الله.") });
      setForm({ name: "", email: "", subject: "", message: "" });
    } catch {
      toast({ title: t("We couldn't send your message", "تعذر إرسال رسالتك"),
        description: t("Please try again or contact us directly by WhatsApp or email.", "يرجى المحاولة مجددًا أو التواصل معنا عبر واتساب أو البريد الإلكتروني."),
        variant: "destructive" });
    } finally { setSubmitting(false); }
  };

  const methods = [
    ...numbers.map((n, i) => ({ icon: i ? Phone : MessageCircle, label: i ? t("Call", "اتصال") : "WhatsApp", value: n.display, href: i ? `tel:+${n.link}` : `https://wa.me/${n.link}?text=${waText}` })),
    { icon: Mail, label: t("Email", "البريد"), value: EMAIL, href: `mailto:${EMAIL}` },
  ];
  const fields = [
    ["name", t("Name", "الاسم"), "text"],
    ["email", t("Email", "البريد الإلكتروني"), "email"],
    ["subject", t("Subject", "الموضوع"), "text"],
  ] as const;

  return (
    <div className="min-h-full bg-white text-slate-800">
      <Helmet>
        <title>Contact Tahleem Academy</title>
        <meta name="description" content="Contact Tahleem Academy about courses, registration and fees." />
      </Helmet>
      <div className="mx-auto max-w-md px-5 py-10">
        <h1 className="text-center text-3xl font-bold text-primary">{t("Contact us", "تواصل معنا")}</h1>
        <p className="mt-2 text-center text-sm text-slate-500">{t("Questions about courses, registration or fees.", "للاستفسار عن الدروس والتسجيل والرسوم")}</p>

        <div className="mt-8 divide-y divide-slate-100 rounded-2xl border border-slate-200">
          {methods.map(m => (
            <a key={m.href} href={m.href} className="flex items-center gap-4 px-4 py-3.5">
              <m.icon className="h-5 w-5 text-primary" />
              <span className="flex-1 text-sm font-medium">{m.label}</span>
              <span dir="ltr" className="text-sm text-slate-500">{m.value}</span>
            </a>
          ))}
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-4">
          <h2 className="text-lg font-semibold text-primary">{t("Send a message", "أرسل رسالة")}</h2>
          {fields.map(([key, label, type]) => (
            <div key={key}>
              <Input type={type} aria-label={label} placeholder={label} value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })} className="h-11 rounded-xl bg-white" />
              {errors[key] && <p className="mt-1 text-xs text-destructive">{errors[key]}</p>}
            </div>
          ))}
          <div>
            <Textarea rows={4} aria-label={t("Message", "الرسالة")} placeholder={t("Message", "الرسالة")} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} className="rounded-xl bg-white" />
            {errors.message && <p className="mt-1 text-xs text-destructive">{errors.message}</p>}
          </div>
          <Button type="submit" disabled={submitting} className="h-11 w-full rounded-xl">
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : t("Send", "إرسال")}
          </Button>
        </form>
      </div>
    </div>
  );
};

export default Contact;
