import type {ComponentProps} from 'react'

type FieldLabel =
  | {wrapped:true; id?:string; 'aria-label'?:string}
  | {wrapped?:false; id:string; 'aria-label'?:string}
  | {wrapped?:false; id?:string; 'aria-label':string}

type FieldProps = Pick<ComponentProps<'input'>, 'ref' | 'name' | 'onChange' | 'onFocus' |
  'onBlur' | 'onKeyDown' | 'disabled' | 'required' | 'placeholder' | 'spellCheck' |
  'inputMode' | 'step' | 'title' | 'autoComplete' | 'aria-describedby' | 'aria-invalid' | 'min' | 'max' |
  'value' | 'defaultValue' | 'readOnly'> & FieldLabel

/** Campo simples com label associado ou aria-label. Para pesquisa em opções use SearchChoice. */
export function Input({type='text', wrapped: _wrapped, ...props}:FieldProps & {type?:'text'|'search'|'number'|'url'}){
  return <input {...props} type={type} data-field="input"/>
}

/** Lista curta. Vincule um label por id, envolva o campo ou forneça aria-label. */
export function Select(props: Pick<ComponentProps<'select'>, 'id'|'name'|'title'|'aria-label'|
  'aria-describedby'|'aria-invalid'|'autoComplete'|'spellCheck'|'value'|'onChange'|'onKeyDown'|
  'disabled'|'required'|'children'|'ref'>) {
  return <select {...props} data-field="select"/>
}

/** Envolva o controle e o texto em label. Agrupe alternativas pelo mesmo name. */
export function Check({type='checkbox', ...props}: Pick<ComponentProps<'input'>, 'id'|'checked'|
  'value'|'onChange'|'disabled'|'aria-label'|'aria-describedby'|'ref'> &
  ({type?:'checkbox';name?:string} | {type:'radio';name:string})) {
  return <input {...props} type={type} data-field="check"/>
}

/** Texto de várias linhas. Atalhos específicos permanecem com o formulário. */
export function Textarea({wrapped: _wrapped, ...props}: FieldLabel & Pick<ComponentProps<'textarea'>,
  'rows'|'placeholder'|'value'|'onChange'|'onKeyDown'|'disabled'|'required'|'ref'|
  'aria-describedby'|'aria-invalid'|'spellCheck'|'readOnly'>) {
  return <textarea {...props} data-field="textarea"/>
}
