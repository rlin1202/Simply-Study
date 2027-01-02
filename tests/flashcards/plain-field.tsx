/** Takes the place of the field with the editor, which needs a real browser. */
export const DescriptionField = ({ label, value, onChange, error, ref }: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  error: string | null;
  ref: React.Ref<HTMLTextAreaElement>;
}) => (
  <>
    <textarea ref={ref} aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} />
    {error && <p role="alert">{error}</p>}
  </>
);
