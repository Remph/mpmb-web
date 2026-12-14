/** An entry of PickList: what it sets, its name, a line about it and its source. */
export interface PickOption {
  value: string;
  label: string;
  line?: string;
  source?: string;
}

/** An entry of the feat picker: what it does, to read before taking it. */
export interface FeatOption extends PickOption {
  /** MPMB's full rule text, else its short sheet text; empty where MPMB has neither. */
  text: string;
}
